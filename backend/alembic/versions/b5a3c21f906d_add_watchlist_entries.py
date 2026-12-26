"""Store each user's watched securities and optional closing price targets."""

import sqlalchemy as sa
from alembic import op

revision = "b5a3c21f906d"
down_revision = "af38173b0c25"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "watchlist_entries",
        sa.Column(
            "user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
        ),
        sa.Column("security_id", sa.Integer(), sa.ForeignKey("securities.id"), primary_key=True),
        sa.Column("target_price", sa.Numeric(18, 6)),
        sa.Column("direction", sa.String(12)),
        sa.Column("split_ids", sa.ARRAY(sa.Integer()), nullable=False),
        sa.CheckConstraint("(target_price IS NULL) = (direction IS NULL)", name="target_pair"),
        sa.CheckConstraint("target_price > 0 AND target_price < 1000000000000", name="price_range"),
        sa.CheckConstraint("direction IN ('at_or_above', 'at_or_below')", name="direction_valid"),
    )


def downgrade() -> None:
    if op.get_bind().scalar(sa.text("SELECT EXISTS (SELECT 1 FROM watchlist_entries)")):
        raise RuntimeError("Archive watchlists before removing their table.")
    op.drop_table("watchlist_entries")
