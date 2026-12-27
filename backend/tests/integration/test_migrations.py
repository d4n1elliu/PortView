from datetime import UTC, datetime
from pathlib import Path

import pytest
from alembic.migration import MigrationContext
from alembic.operations import Operations
from alembic.script import ScriptDirectory
from sqlalchemy import inspect

from app.models import ActivityKind, SecurityEvent
from factories import make_user

APP_TABLES = {
    "ai_usage",
    "allocation_plans",
    "benchmark_prices",
    "cash_transfers",
    "conversations",
    "import_batches",
    "income_payments",
    "ledger_events",
    "passkey_challenges",
    "passkeys",
    "price_alert_emails",
    "price_alerts",
    "prices",
    "recovery_codes",
    "report_deliveries",
    "report_subscriptions",
    "research_chunks",
    "research_documents",
    "securities",
    "security_events",
    "stock_splits",
    "trades",
    "user_sessions",
    "users",
    "watchlist_entries",
}


def test_models_match_the_migrations(migrated_engine, alembic):
    alembic("check")


def test_security_activity_cannot_be_dropped_while_populated(db, save):
    owner = save(make_user())
    event = save(
        SecurityEvent(
            user_id=owner.id,
            created_at=datetime.now(UTC),
            kind=ActivityKind.SIGNED_OUT,
            client_label="Safari",
        )
    )
    scripts = ScriptDirectory(str(Path(__file__).resolve().parents[2] / "alembic"))
    revision = scripts.get_revision("ba97151b80b3")
    with (
        Operations.context(MigrationContext.configure(db.connection())),
        pytest.raises(RuntimeError, match="Archive security activity"),
    ):
        revision.module.downgrade()
    db.refresh(event)


def test_migrations_can_be_undone_and_applied_again(migrated_engine, alembic):
    alembic("downgrade", "base")
    assert not APP_TABLES & set(inspect(migrated_engine).get_table_names())

    alembic("upgrade", "head")
    assert APP_TABLES <= set(inspect(migrated_engine).get_table_names())
