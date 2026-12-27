import logging
from unittest.mock import Mock
from uuid import uuid4

import pytest
import sentry_sdk
from fastapi.testclient import TestClient
from sentry_sdk.transport import Transport

from app import config
from app.database import get_db
from app.error_reporting import error_reporting
from app.main import app
from app.observability import log_event
from app.services.price_refresh import RefreshResult
from jobs import refresh_prices


@pytest.fixture
def reports(monkeypatch):
    captured = []

    class MemoryTransport(Transport):
        def capture_envelope(self, envelope):
            captured.append(envelope.get_event())

    client = sentry_sdk.Client
    monkeypatch.setattr(config, "SENTRY_DSN", f"https://{uuid4().hex}@example.invalid/1")
    monkeypatch.setattr(sentry_sdk, "Client", lambda **kw: client(transport=MemoryTransport, **kw))
    return captured


def test_no_client_or_network_by_default(monkeypatch):
    create = Mock()
    monkeypatch.setattr(sentry_sdk, "Client", create)
    with TestClient(app) as client:
        assert client.get("/health").status_code == 200
        log_event("test_failure", level=logging.ERROR)
    create.assert_not_called()


def test_only_sanitised_server_errors_are_reported_and_grouped(monkeypatch, reports):
    def fail():
        raise ValueError("private exception")

    with TestClient(app) as client:
        assert client.get("/health").status_code == 200
        assert client.get("/private-link").status_code == 404
        assert client.get("/holdings/private").status_code == 401
        monkeypatch.setitem(app.dependency_overrides, get_db, fail)
        responses = [
            client.post("/auth/login?token=private", json={"email": "private@example.com"})
            for _ in range(2)
        ]

    log_event("after_shutdown", level=logging.ERROR)
    assert len(reports) == 2
    assert reports[0]["fingerprint"] == reports[1]["fingerprint"]
    for response, event in zip(responses, reports, strict=True):
        assert response.status_code == 500
        assert event["message"] == "request_failed"
        assert event["tags"]["request_id"] == response.headers["x-request-id"]
        assert event["tags"]["route"] == "/auth/login"
        assert event["tags"]["error_type"] == "ValueError"
        assert (
            not {"request", "user", "exception", "breadcrumbs", "server_name", "contexts"}
            & event.keys()
        )
    assert "private" not in str(reports)


def test_price_refresh_reports_only_the_job_outcome(reports, monkeypatch):
    result = RefreshResult(attempted=1, missing=["PRIVATE"])
    monkeypatch.setattr(refresh_prices, "_refresh", lambda: result)
    assert refresh_prices.main() == 1
    (event,) = reports
    assert event["tags"] == {"job": "price_refresh", "outcome": "incomplete"}
    assert "PRIVATE" not in str(event)


def test_bad_configuration_does_not_stop_the_api(monkeypatch, app_events):
    monkeypatch.setattr(config, "SENTRY_DSN", "invalid-private-address")
    with TestClient(app) as client:
        assert client.get("/health").status_code == 200
    (warning,) = app_events("error_reporting_unavailable")
    assert "private" not in str(warning)


def test_broken_reporter_cannot_replace_an_application_error(monkeypatch, app_events):
    broken = Mock()
    broken.capture_event.side_effect = RuntimeError("private event")
    broken.close.side_effect = RuntimeError("private close")
    monkeypatch.setattr(config, "SENTRY_DSN", "local")
    monkeypatch.setattr(sentry_sdk, "Client", lambda **kw: broken)
    with error_reporting(), pytest.raises(ValueError, match="original"):
        log_event("test_failure", level=logging.ERROR)
        raise ValueError("original")
    assert len(app_events("error_reporting_failed")) == 1
    assert len(app_events("error_reporting_close_failed")) == 1
    assert "private" not in str(app_events())
