from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
from alembic.migration import MigrationContext
from alembic.operations import Operations
from alembic.script import ScriptDirectory
from sqlalchemy import inspect, select

from app.models import (
    ActivityKind,
    CashTransfer,
    DashboardLayout,
    DashboardPin,
    HealthAlertPreference,
    ImportBatch,
    IncomePayment,
    NotificationMute,
    PendingRegistration,
    PortfolioAlert,
    PriceAlert,
    ReportDelivery,
    Role,
    SavedView,
    SecurityEvent,
)
from app.services.user_sessions import find_active_session, start_session
from factories import make_security, make_user

APP_TABLES = {
    "ai_usage",
    "allocation_plans",
    "benchmark_prices",
    "cash_transfers",
    "conversations",
    "dashboard_layouts",
    "dashboard_pins",
    "health_alert_preferences",
    "import_batches",
    "income_payments",
    "ledger_events",
    "notification_mutes",
    "passkey_challenges",
    "passkeys",
    "pending_registrations",
    "portfolio_alerts",
    "price_alert_emails",
    "price_alerts",
    "prices",
    "recovery_codes",
    "report_deliveries",
    "report_subscriptions",
    "research_chunks",
    "research_documents",
    "saved_views",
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


def test_personal_portfolio_upgrade_preserves_the_team_and_protects_registrations(db, save):
    owner = save(make_user())
    batch = save(
        ImportBatch(file_name="existing.csv", file_hash="b" * 64, row_count=1, imported_by=owner)
    )
    scripts = ScriptDirectory(str(Path(__file__).resolve().parents[2] / "alembic"))
    revision = scripts.get_revision("c97e134df8a7")
    with Operations.context(MigrationContext.configure(db.connection())):
        revision.module.downgrade()
        revision.module.upgrade()
        db.refresh(batch)
        assert batch.portfolio_owner_id is None and batch.imported_by_id == owner.id

        pending = save(
            PendingRegistration(
                email="new@example.org",
                token_hash="a" * 64,
                expires_at=datetime.now(UTC) + timedelta(minutes=30),
            )
        )
        with pytest.raises(RuntimeError, match="outstanding registrations"):
            revision.module.downgrade()
        db.delete(pending)
        save(make_user(Role.PERSONAL, 2))
        with pytest.raises(RuntimeError, match="personal accounts"):
            revision.module.downgrade()


def test_income_import_upgrade_preserves_payments_and_other_batches(db, save):
    owner, stock = save(make_user(), make_security("BHP"))
    payment = save(
        IncomePayment(
            security=stock,
            paid_on=datetime.now(UTC).date(),
            kind="dividend",
            amount=25,
            recorded_by=owner,
        )
    )
    cash = save(
        ImportBatch(
            kind="cash", file_name="cash.csv", file_hash="c" * 64, row_count=1, imported_by=owner
        )
    )
    scripts = ScriptDirectory(str(Path(__file__).resolve().parents[2] / "alembic"))
    revision = scripts.get_revision("f4f2a549e1d2")
    with Operations.context(MigrationContext.configure(db.connection())):
        revision.module.downgrade()
        revision.module.upgrade()
        db.expire_all()
        assert cash.kind == "cash"
        assert payment.import_batch_id is payment.import_row is None
        assert payment.amount == 25 and payment.security.ticker == "BHP"
        save(
            ImportBatch(
                kind="income",
                file_name="income.csv",
                file_hash="d" * 64,
                row_count=1,
                imported_by=owner,
                rolled_back_at=datetime.now(UTC),
            )
        )
        with pytest.raises(RuntimeError, match="income import history"):
            revision.module.downgrade()


def test_cash_import_upgrade_preserves_existing_records_and_protects_history(db, save):
    owner = save(make_user())
    batch = save(
        ImportBatch(file_name="trades.csv", file_hash="a" * 64, row_count=3, imported_by=owner)
    )
    transfer = save(
        CashTransfer(
            kind="deposit",
            effective_date=datetime.now(UTC).date(),
            amount=100,
            reference="Opening",
            currency="AUD",
            recorded_by=owner,
        )
    )
    scripts = ScriptDirectory(str(Path(__file__).resolve().parents[2] / "alembic"))
    revision = scripts.get_revision("c24820c9c797")
    with Operations.context(MigrationContext.configure(db.connection())):
        revision.module.downgrade()
        revision.module.upgrade()
        db.expire_all()
        assert batch.kind == "trades" and batch.row_count == 3
        assert transfer.import_batch_id is transfer.import_row is None
        assert transfer.amount == 100 and transfer.reference == "Opening"
        save(
            ImportBatch(
                kind="cash",
                file_name="cash.csv",
                file_hash="b" * 64,
                row_count=1,
                imported_by=owner,
            )
        )
        with pytest.raises(RuntimeError, match="cash import history"):
            revision.module.downgrade()


def test_welcome_upgrade_keeps_existing_sessions_and_dashboard_settings(db, save):
    user = save(make_user())
    layout = save(DashboardLayout(user_id=user.id, charts=["performance"], revision=3))
    now = datetime.now(UTC)
    session = start_session(db, user, now)
    session_id = session.id
    user.welcome_dismissed = session.welcome_dismissed = True
    db.flush()

    scripts = ScriptDirectory(str(Path(__file__).resolve().parents[2] / "alembic"))
    revision = scripts.get_revision("f69bf681ae25")
    with Operations.context(MigrationContext.configure(db.connection())):
        revision.module.downgrade()
        revision.module.upgrade()
    db.expire_all()

    assert find_active_session(db, session_id, now) is session
    assert session.welcome_dismissed is user.welcome_dismissed is False
    assert layout.revision == 3
    assert layout.charts == ["performance"]


@pytest.mark.parametrize("pins_only", [False, True])
def test_dashboard_downgrade_protects_custom_charts_and_pins(db, save, pins_only):
    owner = save(make_user())
    layout = save(DashboardLayout(user_id=owner.id, charts=None if pins_only else []))
    if pins_only:
        view = save(
            SavedView(user_id=owner.id, name="Buys", name_key="buys", settings={"page": "trades"})
        )
        save(DashboardPin(view_id=view.id, position=1))
    scripts = ScriptDirectory(str(Path(__file__).resolve().parents[2] / "alembic"))
    revision = scripts.get_revision("f500275e8eec")
    with Operations.context(MigrationContext.configure(db.connection())):
        with pytest.raises(RuntimeError, match="Restore dashboard defaults"):
            revision.module.downgrade()
        layout.charts = None
        if pins_only:
            db.delete(view)
        db.flush()
        revision.module.downgrade()
        revision.module.upgrade()


def test_saved_views_protect_personal_settings_on_downgrade(db, save):
    owner = save(make_user())
    view = save(
        SavedView(user_id=owner.id, name="Sales", name_key="sales", settings={"page": "trades"})
    )
    scripts = ScriptDirectory(str(Path(__file__).resolve().parents[2] / "alembic"))
    revision = scripts.get_revision("618f9ac5adf8")
    with (
        Operations.context(MigrationContext.configure(db.connection())),
        pytest.raises(RuntimeError, match="remove saved views"),
    ):
        revision.module.downgrade()
    db.refresh(view)


@pytest.mark.parametrize("indefinite", [False, True])
def test_notification_mutes_protect_active_settings_on_downgrade(db, save, indefinite):
    now = datetime.now(UTC)
    owner = save(make_user())
    mute = save(
        NotificationMute(
            user_id=owner.id,
            category="watchlist",
            muted_until=None if indefinite else now + timedelta(hours=1),
        )
    )
    scripts = ScriptDirectory(str(Path(__file__).resolve().parents[2] / "alembic"))
    revision = scripts.get_revision("66e4386402b4")
    with Operations.context(MigrationContext.configure(db.connection())):
        with pytest.raises(RuntimeError, match="active notification mutes"):
            revision.module.downgrade()
        db.refresh(mute)
        mute.muted_until = now - timedelta(minutes=5)
        db.flush()
        revision.module.downgrade()
        revision.module.upgrade()
    assert db.scalar(select(NotificationMute.user_id)) is None


def test_notification_upgrade_preserves_read_prices_and_quiets_older_history(db, save):
    now = datetime.now(UTC)
    owner, security = save(make_user(), make_security("BHP"))
    save(HealthAlertPreference(user_id=owner.id))
    existing = save(
        SecurityEvent(
            user_id=owner.id,
            created_at=now,
            kind=ActivityKind.PASSWORD_CHANGED,
            client_label="Chrome",
        ),
        PortfolioAlert(
            user_id=owner.id,
            alert_key="drawdown",
            details={},
            opened_on=now.date(),
            last_seen_on=now.date(),
        ),
        ReportDelivery(
            user_id=owner.id,
            date_from=now.date(),
            date_to=now.date(),
            frequency="weekly",
            status="sent",
            attempts=1,
            updated_at=now,
        ),
    )
    prices = save(
        *[
            PriceAlert(
                user_id=owner.id,
                security_id=security.id,
                price_date=now.date(),
                currency="AUD",
                direction="at_or_above",
                target_price=5,
                close=6,
                is_read=read,
            )
            for read in (False, True)
        ]
    )
    scripts = ScriptDirectory(str(Path(__file__).resolve().parents[2] / "alembic"))
    revision = scripts.get_revision("6ee75a31099c")
    with Operations.context(MigrationContext.configure(db.connection())):
        revision.module.downgrade()
        revision.module.upgrade()
    db.expire_all()
    assert all(row.is_read for row in existing)
    assert [row.is_read for row in prices] == [False, True]
    assert all(row.created_at is None for row in prices)
    event = save(
        SecurityEvent(
            user_id=owner.id,
            created_at=now,
            kind=ActivityKind.PASSWORD_RESET,
            client_label="Chrome",
        )
    )
    assert not event.is_read


@pytest.mark.parametrize("custom_limit", [True, False])
def test_health_alert_downgrade_protects_settings_and_history(db, save, custom_limit):
    owner = save(make_user())
    settings = save(
        HealthAlertPreference(user_id=owner.id, drawdown_limit_pct=5 if custom_limit else 10)
    )
    if not custom_limit:
        today = datetime.now(UTC).date()
        save(
            PortfolioAlert(
                user_id=owner.id,
                alert_key="drawdown",
                details={"kind": "drawdown"},
                opened_on=today,
                last_seen_on=today,
            )
        )
    scripts = ScriptDirectory(str(Path(__file__).resolve().parents[2] / "alembic"))
    revision = scripts.get_revision("08cdc19e5eb8")
    with (
        Operations.context(MigrationContext.configure(db.connection())),
        pytest.raises(RuntimeError, match="Archive portfolio health alerts"),
    ):
        revision.module.downgrade()
    db.refresh(settings)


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
