"""Keep personal price alerts and the last evaluated watchlist close."""

import sqlalchemy as sa
from alembic import op

revision = "716f0a4d3c89"
down_revision = "b5a3c21f906d"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("watchlist_entries", sa.Column("checked_through", sa.Date()))
    op.add_column(
        "watchlist_entries",
        sa.Column("was_reached", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    op.create_table(
        "price_alerts",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False
        ),
        sa.Column("security_id", sa.Integer(), sa.ForeignKey("securities.id"), nullable=False),
        sa.Column("price_date", sa.Date(), nullable=False),
        sa.Column("currency", sa.String(3), nullable=False),
        sa.Column("direction", sa.String(12), nullable=False),
        sa.Column("target_price", sa.Numeric(18, 6), nullable=False),
        sa.Column("close", sa.Numeric(18, 6), nullable=False),
        sa.Column("is_read", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.CheckConstraint("direction IN ('at_or_above', 'at_or_below')", name="direction_valid"),
        sa.CheckConstraint("target_price > 0 AND close > 0", name="prices_positive"),
    )
    op.create_index("ix_price_alerts_user_id_id", "price_alerts", ["user_id", "id"])


def downgrade() -> None:
    if op.get_bind().scalar(sa.text("SELECT EXISTS (SELECT 1 FROM price_alerts)")):
        raise RuntimeError("Archive price alerts before removing their table.")
    op.drop_table("price_alerts")
    op.drop_column("watchlist_entries", "was_reached")
    op.drop_column("watchlist_entries", "checked_through")
