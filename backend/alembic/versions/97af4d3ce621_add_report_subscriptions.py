"""Schedule opt-in portfolio emails per account and frequency."""

import sqlalchemy as sa
from alembic import op

revision = "97af4d3ce621"
down_revision = "c31f84de06b2"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "report_subscriptions",
        sa.Column(
            "user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
        ),
        sa.Column("frequency", sa.String(7), primary_key=True),
        sa.Column("scheduled_for", sa.DateTime(timezone=True), nullable=False),
        sa.Column("next_attempt_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("attempts", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("last_sent_at", sa.DateTime(timezone=True)),
        sa.CheckConstraint("frequency IN ('weekly', 'monthly')", name="frequency_valid"),
        sa.CheckConstraint("attempts >= 0", name="attempts_nonnegative"),
    )
    op.create_index(
        "ix_report_subscriptions_next_attempt_at", "report_subscriptions", ["next_attempt_at"]
    )


def downgrade() -> None:
    if op.get_bind().scalar(sa.text("SELECT EXISTS (SELECT 1 FROM report_subscriptions)")):
        raise RuntimeError("Archive portfolio report preferences before downgrading.")
    op.drop_table("report_subscriptions")
