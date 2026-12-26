from datetime import UTC, datetime
from threading import Event
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.exc import SQLAlchemyError

from app import config
from app.main import app
from app.services import mail, price_alert_mail, report_schedule


@pytest.fixture
def configured(monkeypatch):
    for key, value in {
        "SMTP_HOST": "smtp.example.com",
        "SMTP_USERNAME": "mailer",
        "SMTP_PASSWORD": "test-only",
        "SMTP_FROM": "noreply@example.com",
    }.items():
        monkeypatch.setenv(key, value)
    monkeypatch.setattr(config, "CORS_ORIGINS", ["https://app.example.com"])


def test_email_needs_a_trusted_origin_and_complete_settings(configured, monkeypatch):
    settings = config.mail_settings()
    assert settings.origin == "https://app.example.com"
    assert "test-only" not in repr(settings)
    monkeypatch.setattr(config, "CORS_ORIGINS", ["http://app.example.com"])
    assert config.mail_settings() is None
    monkeypatch.setattr(config, "CORS_ORIGINS", ["http://localhost:5173"])
    assert config.mail_settings().origin == "http://localhost:5173"
    monkeypatch.delenv("SMTP_PASSWORD")
    assert config.mail_settings() is None


@pytest.mark.parametrize("port", [587, 465])
def test_delivery_uses_tls_before_login(configured, monkeypatch, port):
    monkeypatch.setenv("SMTP_PORT", str(port))
    with patch("smtplib.SMTP") as smtp, patch("smtplib.SMTP_SSL") as smtp_ssl:
        settings = config.mail_settings()
        assert mail.send(settings, "user@example.com", "Reset", "sample")
    factory = smtp_ssl if port == 465 else smtp
    client = factory.return_value
    methods = [call[0] for call in client.method_calls]
    assert methods == (["starttls"] if port == 587 else []) + ["login", "send_message"]
    tls = factory if port == 465 else client.starttls
    assert tls.call_args.kwargs["context"].check_hostname
    assert client.send_message.call_args.args[0]["To"] == "user@example.com"
    assert "Resend-Idempotency-Key" not in client.send_message.call_args.args[0]


def test_delivery_error_does_not_log_private_details(configured, caplog):
    with patch("smtplib.SMTP", side_effect=OSError("sensitive message")):
        assert not mail.send(config.mail_settings(), "user@example.com", "Reset", "link text")
    assert "delivery failed" in caplog.text
    assert "sensitive message" not in caplog.text
    assert "user@example.com" not in caplog.text


def test_smtp_disconnect_after_acceptance_does_not_trigger_retry(configured):
    with patch("smtplib.SMTP") as smtp:
        smtp.return_value.__exit__.side_effect = OSError("disconnect")
        assert mail.send(config.mail_settings(), "user@example.com", "Alert", "sample")


def test_sender_checks_more_often_around_weekday_refresh():
    assert price_alert_mail._idle_seconds(datetime(2026, 12, 14, 8, 23, tzinfo=UTC)) == 120
    assert price_alert_mail._idle_seconds(datetime(2026, 12, 13, 8, 23, tzinfo=UTC)) == 37 * 60


@pytest.mark.parametrize(
    "sender, flag",
    [
        (price_alert_mail, "PRICE_ALERT_EMAILS_ENABLED"),
        (report_schedule, "PORTFOLIO_REPORTS_ENABLED"),
    ],
)
def test_sender_only_runs_when_enabled_and_handles_database_failure(
    configured, monkeypatch, caplog, sender, flag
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
