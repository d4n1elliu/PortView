"""Record cash dividends and distributions."""

import sqlalchemy as sa
from alembic import op

revision = "d9b28a2ae0e1"
down_revision = "45bc91a100ce"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "income_payments",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("security_id", sa.Integer(), sa.ForeignKey("securities.id"), nullable=False),
        sa.Column("paid_on", sa.Date(), nullable=False),
        sa.Column("kind", sa.String(16), nullable=False),
        sa.Column("amount", sa.Numeric(18, 2), nullable=False),
        sa.Column("recorded_by_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("voided_at", sa.DateTime(timezone=True)),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.CheckConstraint("amount > 0", name="amount_positive"),
        sa.CheckConstraint("kind IN ('dividend', 'distribution')", name="kind_valid"),
    )
    op.create_index(
        "uq_active_income_payment",
        "income_payments",
        ["security_id", "paid_on", "kind", "amount"],
        unique=True,
        postgresql_where=sa.text("voided_at IS NULL"),
    )


def downgrade() -> None:
    op.drop_table("income_payments")
