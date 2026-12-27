from datetime import UTC, datetime
from unittest.mock import patch

import pytest

from app import config
from app.modules.watchlist import price_alert_mail
from app.services import mail


def test_email_needs_a_trusted_origin_and_complete_settings(configured_mail, monkeypatch):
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
def test_delivery_uses_tls_before_login(configured_mail, monkeypatch, port):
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


def test_delivery_error_does_not_log_private_details(configured_mail, app_events):
    with patch("smtplib.SMTP", side_effect=OSError("sensitive message")):
        assert not mail.send(config.mail_settings(), "user@example.com", "Reset", "link text")
    (event,) = app_events("email_delivery_failed")
    assert event["error_type"] == "OSError"
    assert event["level"] == "ERROR"
    assert all(
        value not in str(event) for value in ("sensitive message", "user@example.com", "link text")
    )


def test_smtp_disconnect_after_acceptance_does_not_trigger_retry(configured_mail):
    with patch("smtplib.SMTP") as smtp:
        smtp.return_value.__exit__.side_effect = OSError("disconnect")
        assert mail.send(config.mail_settings(), "user@example.com", "Alert", "sample")


def test_sender_checks_more_often_around_weekday_refresh():
    assert price_alert_mail._idle_seconds(datetime(2026, 12, 14, 8, 23, tzinfo=UTC)) == 120
    assert price_alert_mail._idle_seconds(datetime(2026, 12, 13, 8, 23, tzinfo=UTC)) == 37 * 60
