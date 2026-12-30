import secrets
import subprocess
import sys
from datetime import date
from pathlib import Path
from unittest.mock import Mock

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
    monkeypatch.setenv("SMTP_HOST", "smtp.example.org")
    partial = dict(verify_release.configuration_checks(require_mail=False))
    assert partial["SMTP sender and email link origin configured"] is False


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


def test_database_errors_are_redacted(monkeypatch, capsys):
    monkeypatch.setattr(sys, "argv", ["verify_release", "--database"])
    monkeypatch.setattr("app.database.SessionLocal", Mock(side_effect=ValueError("private detail")))
    assert verify_release.main() == 2
    output = capsys.readouterr()
    assert "ERROR" in output.err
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
    db.scalar.side_effect = [limited, 0 if limited else 1]
    db.scalars.side_effect = [
        tables if limited else tables - {"trades"},
        [1] if limited else [1, 2, 3],
    ]
    results = verify_release.database_checks(db)
    first = db.mock_calls[0]
    assert first[0] == "execute" and str(first.args[0]) == "SET TRANSACTION READ ONLY"
    db.commit.assert_not_called()
    latest.assert_called_once_with(db, up_to=today)
    assert len(results) == 4 and all(passed is limited for _, passed in results)
    if not limited:
        assert "1 current, 1 stale, 1 missing" in results[-1][0]
        assert "2026-12-18" in results[-1][0]
