"""Store per-account notification bell preferences."""

import sqlalchemy as sa
from alembic import op

revision = "66e4386402b4"
down_revision = "6ee75a31099c"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "notification_mutes",
        sa.Column(
            "user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
        ),
        sa.Column("category", sa.String(12), primary_key=True),
        sa.Column("muted_until", sa.DateTime(timezone=True)),
        sa.CheckConstraint("category IN ('health', 'watchlist', 'reports')", name="category_valid"),
    )


def downgrade() -> None:
    op.execute("LOCK TABLE notification_mutes IN ACCESS EXCLUSIVE MODE")
    if op.get_bind().scalar(
        sa.text(
            "SELECT EXISTS (SELECT 1 FROM notification_mutes "
            "WHERE muted_until IS NULL OR muted_until > CURRENT_TIMESTAMP)"
        )
    ):
        raise RuntimeError("Resume or archive active notification mutes before downgrading.")
    op.drop_table("notification_mutes")
