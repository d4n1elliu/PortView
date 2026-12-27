from threading import Event

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.exc import SQLAlchemyError

from app.main import app
from app.modules.watchlist import price_alert_mail
from app.services import report_schedule


@pytest.mark.parametrize(
    "sender, flag",
    [
        (price_alert_mail, "PRICE_ALERT_EMAILS_ENABLED"),
        (report_schedule, "PORTFOLIO_REPORTS_ENABLED"),
    ],
)
def test_sender_only_runs_when_enabled_and_handles_database_failure(
    configured_mail, monkeypatch, caplog, sender, flag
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
    assert "SQLAlchemyError" in caplog.text and "private" not in caplog.text
