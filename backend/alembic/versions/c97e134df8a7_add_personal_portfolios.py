"""Keep self-service portfolios separate from the original shared portfolio."""

import sqlalchemy as sa
from alembic import op

revision = "c97e134df8a7"
down_revision = "f4f2a549e1d2"
branch_labels = None
depends_on = None

TABLES = (
    "allocation_plans",
    "cash_transfers",
    "import_batches",
    "income_payments",
    "ledger_events",
    "stock_splits",
    "trades",
)
ACTIVE_INDEXES = (
    ("uq_active_import_file", "import_batches", ["file_hash"], "rolled_back_at"),
    ("uq_active_split_date", "stock_splits", ["security_id", "effective_date"], "reversed_at"),
    (
        "uq_active_income_payment",
        "income_payments",
        ["security_id", "paid_on", "kind", "amount"],
        "voided_at",
    ),
    (
        "uq_active_cash_transfer",
        "cash_transfers",
        ["currency", "effective_date", "kind", "amount", "reference"],
        "voided_at",
    ),
)


def _roles(condition: str) -> None:
    name = op.f("ck_users_role_valid")
    op.drop_constraint(name, "users", type_="check")
    op.create_check_constraint(name, "users", condition)


def _uniqueness(*, scoped: bool) -> None:
    prefix = ["portfolio_owner_id"] if scoped else []
    options = {"postgresql_nulls_not_distinct": True} if scoped else {}
    for name, table, keys, end in ACTIVE_INDEXES:
        op.drop_index(name, table_name=table)
        op.create_index(
            name,
            table,
            prefix + keys,
            unique=True,
            postgresql_where=sa.text(f"{end} IS NULL"),
            **options,
        )
    op.drop_constraint("uq_allocation_revision", "allocation_plans", type_="unique")
    op.create_unique_constraint(
        "uq_allocation_revision", "allocation_plans", prefix + ["currency", "revision"], **options
    )


def upgrade() -> None:
    _roles("role IN ('operations', 'portfolio_manager', 'analyst', 'personal')")
    op.create_table(
        "pending_registrations",
        sa.Column("email", sa.String(254), primary_key=True),
        sa.Column("token_hash", sa.String(64), nullable=False, unique=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False, index=True),
    )
    for table in TABLES:
        op.add_column(
            table, sa.Column("portfolio_owner_id", sa.Integer(), sa.ForeignKey("users.id"))
        )
        op.create_index(f"ix_{table}_portfolio_owner_id", table, ["portfolio_owner_id"])
        op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")
        op.execute(f"ALTER TABLE {table} FORCE ROW LEVEL SECURITY")
        op.execute(
            f"CREATE POLICY portfolio_isolation ON {table} USING (portfolio_owner_id "
            "IS NOT DISTINCT FROM nullif(current_setting('portview.portfolio_owner_id', true), '')::integer)"
        )
    _uniqueness(scoped=True)


def downgrade() -> None:
    op.execute("LOCK TABLE users, pending_registrations IN ACCESS EXCLUSIVE MODE")
    if op.get_bind().scalar(
        sa.text(
            "SELECT EXISTS (SELECT 1 FROM users WHERE role = 'personal') "
            "OR EXISTS (SELECT 1 FROM pending_registrations WHERE expires_at > now())"
        )
    ):
        raise RuntimeError(
            "Archive personal accounts and outstanding registrations before downgrading."
        )
    for table in TABLES:
        op.execute(f"ALTER TABLE {table} DISABLE ROW LEVEL SECURITY")
        if op.get_bind().scalar(
            sa.text(f"SELECT EXISTS (SELECT 1 FROM {table} WHERE portfolio_owner_id IS NOT NULL)")
        ):
            raise RuntimeError("Archive personal portfolios before downgrading.")
        op.execute(f"DROP POLICY portfolio_isolation ON {table}")
        op.execute(f"ALTER TABLE {table} NO FORCE ROW LEVEL SECURITY")
    _uniqueness(scoped=False)
    for table in TABLES:
        op.drop_column(table, "portfolio_owner_id")
    op.drop_table("pending_registrations")
    _roles("role IN ('operations', 'portfolio_manager', 'analyst')")
