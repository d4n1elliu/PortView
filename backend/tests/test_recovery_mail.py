"""Verify the SMTP transport without connecting to a mail provider."""

from unittest.mock import patch

import pytest

from app import config
from app.services import recovery_mail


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
    settings = config.recovery_mail()
    assert settings.origin == "https://app.example.com"
    assert "test-only" not in repr(settings)
    monkeypatch.setattr(config, "CORS_ORIGINS", ["http://app.example.com"])
    assert config.recovery_mail() is None
    monkeypatch.setattr(config, "CORS_ORIGINS", ["http://localhost:5173"])
    assert config.recovery_mail().origin == "http://localhost:5173"
    monkeypatch.delenv("SMTP_PASSWORD")
    assert config.recovery_mail() is None


@pytest.mark.parametrize("port", [587, 465])
def test_delivery_uses_tls_before_login(configured, monkeypatch, port):
    monkeypatch.setenv("SMTP_PORT", str(port))
    with patch("smtplib.SMTP") as smtp, patch("smtplib.SMTP_SSL") as smtp_ssl:
        settings = config.recovery_mail()
        recovery_mail.send(settings, "user@example.com", "Reset", "sample")
    factory = smtp_ssl if port == 465 else smtp
    client = factory.return_value
    methods = [call[0] for call in client.method_calls]
    assert methods == (["starttls"] if port == 587 else []) + ["login", "send_message"]
    tls = factory if port == 465 else client.starttls
    assert tls.call_args.kwargs["context"].check_hostname
    assert client.send_message.call_args.args[0]["To"] == "user@example.com"


def test_delivery_error_does_not_log_private_details(configured, caplog):
    with patch("smtplib.SMTP", side_effect=OSError("sensitive message")):
        recovery_mail.send(config.recovery_mail(), "user@example.com", "Reset", "link text")
    assert "delivery failed" in caplog.text
    assert "sensitive message" not in caplog.text
    assert "user@example.com" not in caplog.text
