import os
from dataclasses import dataclass, field
from pathlib import Path
from urllib.parse import urlsplit

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parent.parent

# Environment variables take precedence over backend/.env.
load_dotenv(BACKEND_DIR / ".env")

_PSYCOPG_SCHEME = "postgresql+psycopg://"


def _use_psycopg_driver(url: str) -> str:
    """Rewrite the start of a database URL so SQLAlchemy uses psycopg 3.

    The driver is the library that actually talks to PostgreSQL. This project
    installs psycopg 3, but a URL starting with postgresql:// makes SQLAlchemy
    look for the older psycopg2, and one starting with postgres:// is rejected.
    Rewriting both means a URL copied from Neon works without editing.
    """
    for scheme in ("postgresql://", "postgres://"):
        if url.startswith(scheme):
            return _PSYCOPG_SCHEME + url[len(scheme) :]
    return url


def _require(name: str) -> str:
    value = os.getenv(name, "").strip()
    if not value:
        raise RuntimeError(
            f"{name} is not set. Copy backend/.env.example to backend/.env "
            f"and set {name}, or export it in your shell."
        )
    return value


def _optional_int(name: str, default: int) -> int:
    value = os.getenv(name, "").strip()
    return int(value) if value else default


def _optional_flag(name: str) -> bool:
    return os.getenv(name, "").strip().lower() in {"1", "true", "yes", "on"}


def _optional_list(name: str, default: list[str]) -> list[str]:
    value = os.getenv(name, "").strip()
    return [item.strip() for item in value.split(",") if item.strip()] if value else default


DATABASE_URL = _use_psycopg_driver(_require("DATABASE_URL"))

CORS_ORIGINS = _optional_list("CORS_ORIGINS", ["http://localhost:5173"])
SENTRY_DSN = os.getenv("SENTRY_DSN", "").strip()

# Time zone that decides what "today" is for trade dates.
MARKET_TIMEZONE = os.getenv("MARKET_TIMEZONE", "").strip() or "Australia/Sydney"

IMPORT_MAX_FILE_BYTES = _optional_int("IMPORT_MAX_FILE_BYTES", 1024 * 1024)
IMPORT_MAX_ROWS = _optional_int("IMPORT_MAX_ROWS", 5000)
RESEARCH_MAX_FILE_BYTES = _optional_int("RESEARCH_MAX_FILE_BYTES", 10 * 1024 * 1024)

# A price refresh starts this many days before a security's latest stored
# price, or a full lookback ago when it has none.
PRICE_REFRESH_OVERLAP_DAYS = _optional_int("PRICE_REFRESH_OVERLAP_DAYS", 5)
PRICE_LOOKBACK_DAYS = _optional_int("PRICE_LOOKBACK_DAYS", 365)

AI_ENABLED = _optional_flag("AI_ENABLED")
AI_CHAT_MODEL = os.getenv("AI_CHAT_MODEL", "").strip() or "anthropic:claude-opus-5-5"
AI_EMBEDDING_MODEL = (
    os.getenv("AI_EMBEDDING_MODEL", "").strip() or "fastembed:BAAI/bge-small-en-v1.5"
)
AI_RERANK_MODEL = (
    os.getenv("AI_RERANK_MODEL", "").strip() or "fastembed:Xenova/ms-marco-MiniLM-L-6-v2"
)
AI_REQUESTS_PER_HOUR = _optional_int("AI_REQUESTS_PER_HOUR", 20)
AI_DAILY_TOKEN_CAP = _optional_int("AI_DAILY_TOKEN_CAP", 200_000)
AI_TRACING = _optional_flag("LANGSMITH_TRACING")

PASSWORD_LOCKED_EMAILS = [email.lower() for email in _optional_list("PASSWORD_LOCKED_EMAILS", [])]

BENCHMARK_TICKER = os.getenv("BENCHMARK_TICKER", "").strip().upper() or "VAS"

SESSION_MINUTES = _optional_int("SESSION_MINUTES", 480)


def jwt_secret() -> str:
    """Return the secret that signs session tokens.

    Read when a token is signed or checked, not when the app starts, so a job
    that never signs anyone in, such as the price refresh, runs without it.
    """
    return _require("JWT_SECRET")


def cookie_secure(origins: list[str]) -> bool:
    """Return True if the session cookie should be sent over HTTPS only.

    True when every allowed origin uses HTTPS, as in production. Local
    development runs on plain HTTP, where a secure cookie would not be sent.
    """
    return all(origin.startswith("https://") for origin in origins)


COOKIE_SECURE = cookie_secure(CORS_ORIGINS)

DEFAULT_PAGE_SIZE = _optional_int("DEFAULT_PAGE_SIZE", 50)
MAX_PAGE_SIZE = _optional_int("MAX_PAGE_SIZE", 500)


@dataclass(frozen=True)
class MailSettings:
    host: str
    port: int
    username: str
    password: str = field(repr=False)
    sender: str
    origin: str


def mail_settings() -> MailSettings | None:
    host = os.getenv("SMTP_HOST", "").strip()
    username = os.getenv("SMTP_USERNAME", "").strip()
    password = os.getenv("SMTP_PASSWORD", "")
    sender = os.getenv("SMTP_FROM", "").strip()
    if not (host and username and password and sender and CORS_ORIGINS):
        return None

    # Never trust the request host for email links.
    origin = CORS_ORIGINS[0].rstrip("/")
    try:
        url = urlsplit(origin)
        port = _optional_int("SMTP_PORT", 587)
        if not url.hostname or url.username or url.path or url.query or url.fragment:
            return None
        if url.scheme != "https" and not (
            url.scheme == "http" and url.hostname in {"localhost", "127.0.0.1", "::1"}
        ):
            return None
    except ValueError:
        return None
    if not 1 <= port <= 65535:
        return None
    return MailSettings(host, port, username, password, sender, origin)


def price_alert_emails_enabled() -> bool:
    return _optional_flag("PRICE_ALERT_EMAILS_ENABLED")


def health_alert_emails_enabled() -> bool:
    return _optional_flag("HEALTH_ALERT_EMAILS_ENABLED")


def portfolio_reports_enabled() -> bool:
    return _optional_flag("PORTFOLIO_REPORTS_ENABLED")


def price_alert_mail() -> MailSettings | None:
    return mail_settings() if price_alert_emails_enabled() else None


def health_alert_mail() -> MailSettings | None:
    return mail_settings() if health_alert_emails_enabled() else None


def portfolio_report_mail() -> MailSettings | None:
    return mail_settings() if portfolio_reports_enabled() else None
