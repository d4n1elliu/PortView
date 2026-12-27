from sqlalchemy import inspect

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
    "stock_splits",
    "trades",
    "user_sessions",
    "users",
    "watchlist_entries",
}


def test_models_match_the_migrations(migrated_engine, alembic):
    alembic("check")


def test_migrations_can_be_undone_and_applied_again(migrated_engine, alembic):
    alembic("downgrade", "base")
    assert not APP_TABLES & set(inspect(migrated_engine).get_table_names())

    alembic("upgrade", "head")
    assert APP_TABLES <= set(inspect(migrated_engine).get_table_names())
