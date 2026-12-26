"""Store a consistent distribution-adjusted series for the benchmark."""

import sqlalchemy as sa
from alembic import op

revision = "8bd514a7c612"
down_revision = "62ae7cc9135b"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "benchmark_prices",
        sa.Column("security_id", sa.Integer(), sa.ForeignKey("securities.id"), primary_key=True),
        sa.Column("price_date", sa.Date(), primary_key=True),
        sa.Column("adjusted_close", sa.Numeric(22, 10), nullable=False),
        sa.CheckConstraint("adjusted_close > 0", name="adjusted_close_positive"),
    )


def downgrade() -> None:
    op.drop_table("benchmark_prices")
