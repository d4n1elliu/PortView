"""Setup for the tests that run real queries against PostgreSQL."""

import os
import subprocess
import sys
from datetime import datetime, time
from pathlib import Path
from unittest.mock import patch

import pytest
from sqlalchemy.orm import Session

BACKEND_DIR = Path(__file__).resolve().parents[2]
TEST_DATABASE_SUFFIX = "_test"


@pytest.fixture
def fixed_market_day():
    from factories import MARKET_DAY

    # Freeze only the market clock so sessions and delivery retries still use real time.
    with patch("app.services.market_time.datetime") as clock:
        clock.now.side_effect = lambda zone: datetime.combine(MARKET_DAY, time.min, zone)
        yield MARKET_DAY


def _run_alembic(*arguments: str) -> None:
    result = subprocess.run(
        [sys.executable, "-m", "alembic", *arguments],
        cwd=BACKEND_DIR,
        capture_output=True,
        text=True,
        check=False,
    )
    assert result.returncode == 0, result.stdout + result.stderr


@pytest.fixture(scope="session")
def alembic(migrated_engine):
    return _run_alembic


@pytest.fixture(scope="session")
def migrated_engine():
    if not os.environ["TEST_DATABASE_URL"]:
        if os.environ.get("CI"):
            pytest.fail("TEST_DATABASE_URL is not set.")
        pytest.skip("TEST_DATABASE_URL is not set.")

    from app.database import engine

    if not (engine.url.database or "").endswith(TEST_DATABASE_SUFFIX):
        pytest.fail(f"TEST_DATABASE_URL must name a database ending in {TEST_DATABASE_SUFFIX}.")

    _run_alembic("upgrade", "head")
    return engine


@pytest.fixture
def db(migrated_engine):
    with migrated_engine.connect() as connection:
        transaction = connection.begin()
        session = Session(
            bind=connection,
            join_transaction_mode="create_savepoint",
            autoflush=False,
            expire_on_commit=False,
        )
        try:
            yield session
        finally:
            session.close()
            transaction.rollback()


@pytest.fixture
def save(db):

    def save_rows(*rows):
        db.add_all(rows)
        db.flush()
        return rows[0] if len(rows) == 1 else rows

    return save_rows


@pytest.fixture
def assistant_memory(monkeypatch):
    from langgraph.checkpoint.memory import InMemorySaver

    from app.ai.memory import get_checkpointer
    from app.main import app

    memory = InMemorySaver()
    monkeypatch.setitem(app.dependency_overrides, get_checkpointer, lambda: memory)
    return memory
