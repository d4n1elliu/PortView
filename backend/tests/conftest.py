import json
import logging
import os
from pathlib import Path

import pytest
from dotenv import dotenv_values


def _test_database_url() -> str:
    url = os.environ.get("TEST_DATABASE_URL")
    if url is None:
        url = dotenv_values(Path(__file__).resolve().parents[1] / ".env").get("TEST_DATABASE_URL")
    return (url or "").strip()


# Keep application credentials out of tests, including in Alembic subprocesses.
os.environ["TEST_DATABASE_URL"] = _test_database_url()
os.environ["DATABASE_URL"] = os.environ["TEST_DATABASE_URL"] or "postgresql://127.0.0.1:1/unused"
os.environ["PYTHON_DOTENV_DISABLED"] = "1"
os.environ["JWT_SECRET"] = "test-secret-that-is-long-enough-for-hs256"

# Prevent tests from using local API keys or mail credentials.
OPTIONAL_SETTINGS = (
    "AI_ENABLED",
    "AI_CHAT_MODEL",
    "AI_EMBEDDING_MODEL",
    "AI_RERANK_MODEL",
    "AI_REQUESTS_PER_HOUR",
    "AI_DAILY_TOKEN_CAP",
    "ANTHROPIC_API_KEY",
    "OPENAI_API_KEY",
    "LANGSMITH_TRACING",
    "LANGSMITH_API_KEY",
    "LANGSMITH_PROJECT",
    "LANGCHAIN_TRACING_V2",
    "LANGCHAIN_API_KEY",
    "BENCHMARK_TICKER",
    "CORS_ORIGINS",
    "DEFAULT_PAGE_SIZE",
    "HEALTH_ALERT_EMAILS_ENABLED",
    "IMPORT_MAX_FILE_BYTES",
    "IMPORT_MAX_ROWS",
    "MARKET_TIMEZONE",
    "MAX_PAGE_SIZE",
    "PASSWORD_LOCKED_EMAILS",
    "PORTFOLIO_REPORTS_ENABLED",
    "PRICE_ALERT_EMAILS_ENABLED",
    "PRICE_LOOKBACK_DAYS",
    "PRICE_REFRESH_OVERLAP_DAYS",
    "RESEARCH_MAX_FILE_BYTES",
    "SENTRY_DSN",
    "SENTRY_ENVIRONMENT",
    "SESSION_MINUTES",
    "SMTP_HOST",
    "SMTP_PORT",
    "SMTP_USERNAME",
    "SMTP_PASSWORD",
    "SMTP_FROM",
)
os.environ.update(dict.fromkeys(OPTIONAL_SETTINGS, ""))


@pytest.fixture
def app_events(caplog):
    from app.observability import EventFormatter, logger

    caplog.set_level(logging.INFO, logger=logger.name)
    formatter = EventFormatter()

    def read(event=None):
        return [
            json.loads(formatter.format(record))
            for record in caplog.records
            if record.name == logger.name and (event is None or record.msg == event)
        ]

    return read


@pytest.fixture
def configured_mail(monkeypatch):
    from app import config

    for key, value in {
        "SMTP_HOST": "smtp.example.com",
        "SMTP_USERNAME": "mailer",
        "SMTP_PASSWORD": "test-only",
        "SMTP_FROM": "noreply@example.com",
    }.items():
        monkeypatch.setenv(key, value)
    monkeypatch.setattr(config, "CORS_ORIGINS", ["https://app.example.com"])


@pytest.fixture(autouse=True)
def no_real_ai_models(monkeypatch):
    from app.ai import providers

    def refuse(name, *args, **kwargs):
        raise AssertionError(f"A test tried to build the real model {name}. Use a fake one.")

    monkeypatch.setattr("langchain.chat_models.init_chat_model", refuse)
    monkeypatch.setattr("langchain.embeddings.init_embeddings", refuse)
    monkeypatch.setattr("fastembed.TextEmbedding", refuse)
    monkeypatch.setattr("fastembed.rerank.cross_encoder.TextCrossEncoder", refuse)
    providers.get_chat_model.cache_clear()
    providers.get_embeddings.cache_clear()
    providers.get_reranker.cache_clear()


@pytest.fixture
def client_with_session(monkeypatch):
    from fastapi.testclient import TestClient
    from sqlalchemy.orm import Session

    from app.database import get_db
    from app.main import app
    from app.models import UserSession
    from app.routes.auth_checks import get_login_limiter
    from app.routes.dependencies import get_current_session
    from app.services.login_limiter import LoginLimiter

    monkeypatch.setattr(app, "dependency_overrides", app.dependency_overrides.copy())

    def make_client(session, signed_in_as=None):
        limiter = LoginLimiter()
        if session is None:
            session = Session()
        app.dependency_overrides[get_db] = lambda: session
        app.dependency_overrides[get_login_limiter] = lambda: limiter
        if signed_in_as is not None:
            current = UserSession(user=signed_in_as, welcome_dismissed=False)
            app.dependency_overrides[get_current_session] = lambda: current
        return TestClient(app)

    return make_client
