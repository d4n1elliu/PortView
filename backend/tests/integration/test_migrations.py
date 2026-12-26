from sqlalchemy import inspect

APP_TABLES = {
    "allocation_plans",
    "benchmark_prices",
    "cash_transfers",
    "prices",
    "price_alerts",
    "price_alert_emails",
    "report_subscriptions",
    "report_deliveries",
    "research_chunks",
    "research_documents",
    "securities",
    "stock_splits",
    "trades",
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
