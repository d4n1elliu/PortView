"""Record the outcome of each scheduled report without storing email content."""

import sqlalchemy as sa
from alembic import op

revision = "a39f8c91fe28"
down_revision = "97af4d3ce621"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "report_deliveries",
        sa.Column(
            "user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
        ),
        sa.Column("date_to", sa.Date(), primary_key=True),
        sa.Column("frequency", sa.String(7), primary_key=True),
        sa.Column("date_from", sa.Date(), nullable=False),
        sa.Column("status", sa.String(12), nullable=False),
        sa.Column("attempts", sa.Integer(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("next_retry_at", sa.DateTime(timezone=True)),
        sa.CheckConstraint("frequency IN ('weekly', 'monthly')", name="frequency_valid"),
        sa.CheckConstraint(
            "status IN ('sent', 'retrying', 'failed', 'cancelled', 'expired', 'empty', 'invalid')",
            name="status_valid",
        ),
        sa.CheckConstraint("attempts >= 0", name="attempts_nonnegative"),
        sa.CheckConstraint("date_from <= date_to", name="period_valid"),
        sa.CheckConstraint(
            "(status = 'retrying') = (next_retry_at IS NOT NULL)", name="retry_valid"
        ),
    )


def downgrade() -> None:
    if op.get_bind().scalar(sa.text("SELECT EXISTS (SELECT 1 FROM report_deliveries)")):
        raise RuntimeError("Archive portfolio report delivery history before downgrading.")
    op.drop_table("report_deliveries")
