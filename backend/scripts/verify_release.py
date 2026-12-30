"""Check the running backend's release settings without starting the API or sending mail."""

import argparse
import os
import sys
from collections import Counter
from email.utils import parseaddr

from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

Checks = list[tuple[str, bool | None]]


def configuration_checks(*, require_mail: bool) -> Checks:
    from app import config
    from app.modules.passkeys.ceremony import configured_site
    from app.routes import auth

    domain = os.getenv("SITE_DOMAIN", "").strip()
    origin = f"https://{domain}"
    site = configured_site()
    cookies = auth.COOKIE_SETTINGS
    secret = os.getenv("JWT_SECRET", "").strip()
    checks: Checks = [
        (
            "Site, HTTPS origin and passkey domain agree",
            config.CORS_ORIGINS == [origin] and site is not None and site.rp_id == domain,
        ),
        (
            "Secure, HttpOnly, SameSite=Lax session cookies",
            cookies.get("secure") is True
            and cookies.get("httponly") is True
            and cookies.get("samesite") == "lax"
            and cookies.get("path") == "/"
            and not cookies.get("domain")
            and auth.BROWSER_COOKIE.startswith("__Host-"),
        ),
        ("Positive session lifetime", config.SESSION_MINUTES > 0),
        (
            "Session signing key length and placeholder check",
            len(secret.encode()) >= 32 and not secret.startswith("replace-with-"),
        ),
    ]
    mail = config.mail_settings()
    configured = any(
        os.getenv(f"SMTP_{key}") for key in ("HOST", "PORT", "USERNAME", "PASSWORD", "FROM")
    )
    if mail:
        local, _, host = parseaddr(mail.sender)[1].partition("@")
        valid = mail.origin == origin and bool(local and host)
    else:
        valid = False if configured or require_mail else None
    checks.append(("SMTP sender and email link origin configured", valid))
    for label, settings in [
        ("Price alert worker", config.price_alert_mail()),
        ("Health alert worker", config.health_alert_mail()),
        ("Scheduled report worker", config.portfolio_report_mail()),
    ]:
        enabled = settings is not None
        checks.append((label + " configured", enabled if enabled or require_mail else None))
    return checks


def database_checks(db: Session) -> Checks:
    from app import config
    from app.database import Base
    from app.domain.demo_accounts import DEMO_ACCOUNTS
    from app.domain.pricing import price_status
    from app.models import Security, User
    from app.services.market_time import market_today
    from app.services.prices import latest_price_dates

    db.execute(text("SET TRANSACTION READ ONLY"))
    limited = db.scalar(
        text("SELECT NOT (rolsuper OR rolbypassrls) FROM pg_roles WHERE rolname = current_user")
    )
    scoped = {t.name for t in Base.metadata.tables.values() if "portfolio_owner_id" in t.c}
    protected = set(
        db.scalars(
            text("""
                SELECT c.relname FROM pg_class c JOIN pg_policy p ON p.polrelid = c.oid
                WHERE pg_table_is_visible(c.oid) AND c.relrowsecurity AND c.relforcerowsecurity
                  AND p.polname = 'portfolio_isolation' AND p.polcmd = '*'
                  AND p.polqual IS NOT NULL
                  AND NOT EXISTS (
                      SELECT FROM pg_policy other WHERE other.polrelid = c.oid
                      AND other.polpermissive AND other.oid <> p.oid
                  )
            """)
        )
    )
    demo_emails = {a["email"] for a in DEMO_ACCOUNTS} - set(config.PASSWORD_LOCKED_EMAILS)
    unlocked = db.scalar(
        select(func.count()).select_from(User).where(User.is_active, User.email.in_(demo_emails))
    )
    today = market_today()
    latest = latest_price_dates(db, up_to=today)
    active = db.scalars(select(Security.id).where(Security.archived_at.is_(None)))
    dates = [latest.get(key) for key in active]
    counts = Counter(price_status(day, today) for day in dates)
    oldest = min((day for day in dates if day), default=None)
    coverage = (
        f"Active prices as of {today} ({counts['current']} current, "
        f"{counts['stale']} stale, {counts['missing']} missing)"
    )
    if oldest:
        coverage += f", oldest of the latest closes {oldest}"
    return [
        ("Database role lacks superuser and BYPASSRLS privileges", limited is True),
        (
            f"Forced row security and portfolio policy present ({len(scoped & protected)}/{len(scoped)})",
            bool(scoped) and scoped <= protected,
        ),
        ("Active built-in demo passwords locked", unlocked == 0),
        (coverage, bool(counts) and counts["current"] == counts.total()),
    ]


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--database", action="store_true", help="Run read-only PostgreSQL checks.")
    parser.add_argument("--require-mail", action="store_true", help="Require SMTP and all workers.")
    args = parser.parse_args()
    os.environ["PYTHON_DOTENV_DISABLED"] = "1"
    try:
        from app import config

        checks = configuration_checks(require_mail=args.require_mail)
        print("Sentry configured" if config.SENTRY_DSN else "Local logging only")
        print("AI tracing enabled" if config.AI_TRACING else "AI tracing disabled")
        if args.database:
            from app.database import SessionLocal

            with SessionLocal() as db:
                checks.extend(database_checks(db))
        else:
            print("SKIP  Database checks (use --database)")
    except Exception:  # noqa: BLE001 - Configuration and database errors can contain credentials.
        print(
            "ERROR  Could not complete verification. Check settings and connectivity.",
            file=sys.stderr,
        )
        return 2
    statuses = {None: "OFF", True: "PASS", False: "FAIL"}
    for label, passed in checks:
        print(f"{statuses[passed]:4}  {label}")
    return int(any(passed is False for _, passed in checks))


if __name__ == "__main__":
    sys.exit(main())
