"""Track external cash deposits and withdrawals."""

import sqlalchemy as sa
from alembic import op

revision = "09ac2ee391fb"
down_revision = "8bd514a7c612"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "cash_transfers",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("effective_date", sa.Date(), nullable=False),
        sa.Column("kind", sa.String(16), nullable=False),
        sa.Column("currency", sa.String(3), nullable=False),
        sa.Column("amount", sa.Numeric(18, 2), nullable=False),
        sa.Column("reference", sa.String(100), nullable=False),
        sa.Column("recorded_by_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("voided_at", sa.DateTime(timezone=True)),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.CheckConstraint("amount > 0", name="amount_positive"),
        sa.CheckConstraint("kind IN ('deposit', 'withdrawal')", name="kind_valid"),
        sa.CheckConstraint("currency ~ '^[A-Z]{3}$'", name="currency_valid"),
    )
    op.create_index(
        "uq_active_cash_transfer",
        "cash_transfers",
        ["currency", "effective_date", "kind", "amount", "reference"],
        unique=True,
        postgresql_where=sa.text("voided_at IS NULL"),
    )


def downgrade() -> None:
    if op.get_bind().scalar(sa.text("SELECT EXISTS (SELECT 1 FROM cash_transfers)")):
        raise RuntimeError("Archive cash transfers before removing their table.")
    op.drop_table("cash_transfers")
