from threading import Event

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.exc import SQLAlchemyError

from app.main import app
from app.modules.health_alerts import delivery
from app.modules.watchlist import price_alert_mail
from app.services import report_schedule


@pytest.mark.parametrize(
    "sender, flag, job",
    [
        (price_alert_mail, "PRICE_ALERT_EMAILS_ENABLED", "price_alert"),
        (delivery, "HEALTH_ALERT_EMAILS_ENABLED", "health_alert"),
        (report_schedule, "PORTFOLIO_REPORTS_ENABLED", "portfolio_report"),
    ],
)
def test_sender_only_runs_when_enabled_and_handles_database_failure(
    configured_mail, monkeypatch, app_events, sender, flag, job
):
    checked = Event()

    def fail(db, settings, now):
        checked.set()
        raise SQLAlchemyError("private")

    monkeypatch.setattr(sender, "deliver_next", fail)
    with TestClient(app) as client:
        assert client.get("/health").status_code == 200
    assert not checked.is_set()
    monkeypatch.setenv(flag, "true")
    with TestClient(app) as client:
        assert checked.wait(timeout=3)
        assert client.get("/health").status_code == 200
    (event,) = app_events("mail_queue_failed")
    assert event["error_type"] == "SQLAlchemyError"
    assert event["level"] == "ERROR"
    assert event["job"] == job
    assert "request_id" not in event and "private" not in str(event)
