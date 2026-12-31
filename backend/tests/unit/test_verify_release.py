import secrets
import subprocess
import sys
from datetime import date
from pathlib import Path
from unittest.mock import Mock, patch

import pytest
from sqlalchemy.orm import Session

from app import config
from scripts import verify_release


def test_https_release_uses_only_supplied_settings_and_does_not_contact_services():
    environment = {
        "DATABASE_URL": "postgresql://127.0.0.1:1/unused",
        "SITE_DOMAIN": "portfolio.example.org",
        "CORS_ORIGINS": "https://portfolio.example.org",
        "JWT_SECRET": secrets.token_hex(32),
        "SMTP_HOST": "127.0.0.1",
        "SMTP_PORT": "1",
        "SMTP_USERNAME": "sender",
        "SMTP_PASSWORD": secrets.token_hex(16),
        "SMTP_FROM": "PortView <sender@example.org>",
        "PRICE_ALERT_EMAILS_ENABLED": "true",
        "HEALTH_ALERT_EMAILS_ENABLED": "true",
        "PORTFOLIO_REPORTS_ENABLED": "true",
    }
    result = subprocess.run(
        [sys.executable, "-m", "scripts.verify_release", "--require-mail"],
        cwd=Path(__file__).resolve().parents[2],
        env=environment,
        text=True,
        capture_output=True,
        timeout=30,
        check=False,
    )
    assert result.returncode == 0, result.stdout + result.stderr
    assert "SKIP  SMTP connection" in result.stdout
    assert "SKIP  Database checks" in result.stdout
    assert "PASS  Secure, HttpOnly, SameSite=Lax" in result.stdout
    assert "PASS  Scheduled report worker" in result.stdout
    for key in ("JWT_SECRET", "DATABASE_URL", "SMTP_PASSWORD", "SMTP_FROM"):
        assert environment[key] not in result.stdout + result.stderr


def test_missing_mail_is_distinct_from_incomplete_or_required_delivery(monkeypatch):
    optional = dict(verify_release.configuration_checks(require_mail=False))
    assert optional["SMTP sender and email link origin configured"] is None
    required = dict(verify_release.configuration_checks(require_mail=True))
    assert required["SMTP sender and email link origin configured"] is False
    assert required["Scheduled report worker configured"] is False
    probe = dict(verify_release.configuration_checks(require_mail=False, check_smtp=True))
    assert probe["SMTP sender and email link origin configured"] is False
    monkeypatch.setenv("SMTP_HOST", "smtp.example.org")
    partial = dict(verify_release.configuration_checks(require_mail=False))
    assert partial["SMTP sender and email link origin configured"] is False


@pytest.mark.parametrize(
    "flag, worker",
    [
        ("PRICE_ALERT_EMAILS_ENABLED", "Price alert"),
        ("HEALTH_ALERT_EMAILS_ENABLED", "Health alert"),
        ("PORTFOLIO_REPORTS_ENABLED", "Scheduled report"),
    ],
)
def test_enabled_worker_requires_smtp_even_when_other_workers_are_optional(
    monkeypatch, flag, worker
):
    monkeypatch.setenv(flag, "true")
    checks = dict(verify_release.configuration_checks(require_mail=False))
    assert checks["SMTP sender and email link origin configured"] is False
    assert checks[f"{worker} worker configured"] is False
    assert sum(value is None for key, value in checks.items() if "worker" in key) == 2


@pytest.mark.parametrize("port", [465, 587])
def test_smtp_probe_uses_the_delivery_connection_without_sending(
    monkeypatch, configured_mail, port
):
    monkeypatch.setenv("SITE_DOMAIN", "app.example.com")
    monkeypatch.setenv("SMTP_PORT", str(port))
    with patch("smtplib.SMTP") as smtp, patch("smtplib.SMTP_SSL") as smtp_ssl:
        client = (smtp_ssl if port == 465 else smtp).return_value
        client.noop.return_value = (250, b"OK")
        checks = dict(verify_release.configuration_checks(require_mail=False, check_smtp=True))
    assert checks["SMTP login and NOOP (no message sent)"] is True
    assert checks["Scheduled report worker configured"] is None
    assert [call[0] for call in client.method_calls] == (
        (["starttls"] if port == 587 else []) + ["login", "noop"]
    )


def test_smtp_probe_fails_safely_on_login_or_noop_error(monkeypatch, configured_mail, capsys):
    monkeypatch.setenv("SITE_DOMAIN", "app.example.com")
    monkeypatch.setattr(sys, "argv", ["verify_release", "--check-smtp"])
    with patch("smtplib.SMTP") as smtp:
        client = smtp.return_value
        client.login.side_effect = [OSError("private login error"), None]
        client.noop.return_value = (421, b"private response")
        for _ in range(2):
            assert verify_release.main() == 1
            output = capsys.readouterr()
            assert "FAIL  SMTP login" in output.out
            assert "private" not in output.out + output.err
            assert "test-only" not in output.out + output.err
        client.noop.assert_called_once()
        client.send_message.assert_not_called()


def test_bad_origin_credentials_and_worker_switches_fail_without_leaking_values(
    monkeypatch, configured_mail, capsys
):
    monkeypatch.setenv("SITE_DOMAIN", "other.example.org")
    monkeypatch.setenv("JWT_SECRET", "replace-with-a-long-random-string")
    monkeypatch.setattr(config, "SESSION_MINUTES", 0)
    monkeypatch.setattr(sys, "argv", ["verify_release", "--require-mail"])
    assert verify_release.main() == 1
    out = capsys.readouterr().out
    assert "FAIL  Site" in out
    assert "FAIL  Positive session lifetime" in out
    assert "FAIL  Session signing key" in out
    assert "FAIL  SMTP" in out
    assert "FAIL  Price alert" in out
    assert "FAIL  Health alert" in out
    assert "FAIL  Scheduled report" in out
    assert "test-only" not in out and "replace-with" not in out


def test_database_errors_are_redacted_and_preserve_other_results(monkeypatch, capsys):
    monkeypatch.setattr(sys, "argv", ["verify_release", "--database"])
    monkeypatch.setattr("app.database.SessionLocal", Mock(side_effect=ValueError("private detail")))
    assert verify_release.main() == 2
    output = capsys.readouterr()
    assert "ERROR  Could not complete database checks" in output.err
    assert "PASS  Positive session lifetime" in output.out
    assert "private detail" not in output.err + output.out


@pytest.mark.parametrize("limited", [True, False])
def test_read_only_check_covers_role_policies_demo_accounts_and_price_dates(monkeypatch, limited):
    from app.database import Base

    tables = {t.name for t in Base.metadata.tables.values() if "portfolio_owner_id" in t.c}
    today = date(2026, 12, 30)
    monkeypatch.setattr("app.services.market_time.market_today", lambda: today)
    latest = Mock(return_value={1: today, 2: date(2026, 12, 18)})
    monkeypatch.setattr("app.services.prices.latest_price_dates", latest)
    db = Mock(spec=Session)
    monkeypatch.setattr(verify_release.ScriptDirectory, "get_heads", lambda self: ["current"])
    db.scalar.side_effect = [limited, 0 if limited else 1]
    db.scalars.side_effect = [
        ["current"] if limited else ["previous"],
        tables if limited else tables - {"trades"},
        [1] if limited else [1, 2, 3],
    ]
    results = verify_release.database_checks(db)
    first = db.mock_calls[0]
    assert first[0] == "execute" and str(first.args[0]) == "SET TRANSACTION READ ONLY"
    db.commit.assert_not_called()
    latest.assert_called_once_with(db, up_to=today)
    assert len(results) == 5 and all(passed is limited for _, passed in results)
    if not limited:
        assert "1 current, 1 stale, 1 missing" in results[-1][0]
        assert "2026-12-18" in results[-1][0]
