import os
from pathlib import Path

import pytest
from dotenv import dotenv_values

TEST_DATABASE_VARIABLE = "TEST_DATABASE_URL"


def _test_database_url() -> str:
    env_file = dotenv_values(Path(__file__).resolve().parent.parent / ".env")
    return (
        os.environ.get(TEST_DATABASE_VARIABLE) or env_file.get(TEST_DATABASE_VARIABLE) or ""
    ).strip()


os.environ[TEST_DATABASE_VARIABLE] = _test_database_url()
if os.environ[TEST_DATABASE_VARIABLE]:
    os.environ["DATABASE_URL"] = os.environ[TEST_DATABASE_VARIABLE]
elif not os.environ.get("DATABASE_URL", "").strip():
    os.environ["DATABASE_URL"] = "postgresql://test:test@localhost:5432/test"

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
    "IMPORT_MAX_FILE_BYTES",
    "IMPORT_MAX_ROWS",
    "MARKET_TIMEZONE",
    "MAX_PAGE_SIZE",
    "PASSWORD_LOCKED_EMAILS",
    "PORTFOLIO_REPORTS_ENABLED",
    "PRICE_ALERT_EMAILS_ENABLED",
    "RESEARCH_MAX_FILE_BYTES",
    "SESSION_MINUTES",
    "SMTP_HOST",
    "SMTP_PORT",
    "SMTP_USERNAME",
    "SMTP_PASSWORD",
    "SMTP_FROM",
)
os.environ.update(dict.fromkeys(OPTIONAL_SETTINGS, ""))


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


class FakeSession:
    def __init__(self, trades=(), prices=(), users=()):
        self.trades = trades
        self.prices = prices
        self.users = users
        self.user_sessions = []

    def add(self, row):
        self.user_sessions.append(row)

    def commit(self):
        pass

    def scalars(self, statement):
        from app.models import Price, StockSplit

        if statement.column_descriptions[0]["entity"] is StockSplit:
            return []
        asks_for_prices = statement.column_descriptions[0]["entity"] is Price
        return self.prices if asks_for_prices else self.trades

    def execute(self, statement):
        from unittest.mock import Mock

        result = Mock()
        result.all.return_value = []
        return result

    def scalar(self, statement):
        """Return the user or session whose columns equal the values in the query, such as an email.

        Any other query, such as a count, gets None.
        """
        from app.models import User, UserSession

        rows = {User: self.users, UserSession: self.user_sessions}.get(
            statement.column_descriptions[0]["entity"]
        )
        if rows is None:
            return None
        wanted = {
            name.rsplit("_", 1)[0]: value for name, value in statement.compile().params.items()
        }
        for row in rows:
            if all(getattr(row, column) == value for column, value in wanted.items()):
                return row
        return None


def _client(session: FakeSession, signed_in_as=None):
    # Imported here because the app needs DATABASE_URL, which is set above.
    from fastapi.testclient import TestClient

    from app.database import get_db
    from app.main import app
    from app.routes.auth import get_login_limiter
    from app.routes.dependencies import get_current_user
    from app.services.login_limiter import LoginLimiter

    # A new limiter each time, so one test's failed sign-ins cannot block another's.
    limiter = LoginLimiter()
    app.dependency_overrides[get_db] = lambda: session
    app.dependency_overrides[get_login_limiter] = lambda: limiter
    if signed_in_as is not None:
        app.dependency_overrides[get_current_user] = lambda: signed_in_as
    return TestClient(app)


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
def fake_chat_model():
    from ai_fakes import scripted_chat_model

    return scripted_chat_model


@pytest.fixture
def fake_embeddings():
    from ai_fakes import FakeEmbeddings

    return FakeEmbeddings()


@pytest.fixture
def assistant_memory():
    from langgraph.checkpoint.memory import InMemorySaver

    from app.ai.memory import get_checkpointer
    from app.main import app

    memory = InMemorySaver()
    app.dependency_overrides[get_checkpointer] = lambda: memory
    return memory


@pytest.fixture
def _restore_app():
    """Undo the changes _client makes to the app, after the test."""
    yield
    from app.main import app

    app.dependency_overrides.clear()


@pytest.fixture
def client_with_session(_restore_app):
    return _client


@pytest.fixture
def client_with_data(_restore_app):
    """Make a test client, signed in, whose database holds the given trades and prices."""
    from app.models import Role
    from factories import make_user

    return lambda trades, prices=None: _client(
        FakeSession(trades, prices or []), signed_in_as=make_user(Role.OPERATIONS)
    )


@pytest.fixture
def client_with_users(_restore_app):
    """Make a test client whose database holds the given users."""
    return lambda *users: _client(FakeSession(users=users))
