"""Opt in to watchlist email and queue one delivery per new alert."""

import sqlalchemy as sa
from alembic import op

revision = "c31f84de06b2"
down_revision = "716f0a4d3c89"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column("price_alert_emails", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    op.create_table(
        "price_alert_emails",
        sa.Column(
            "alert_id",
            sa.Integer(),
            sa.ForeignKey("price_alerts.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("status", sa.String(10), nullable=False, server_default="pending"),
        sa.Column("attempts", sa.Integer(), nullable=False, server_default="0"),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.Column(
            "next_attempt_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column("sent_at", sa.DateTime(timezone=True)),
        sa.CheckConstraint(
            "status IN ('pending', 'sent', 'failed', 'cancelled')", name="status_valid"
        ),
        sa.CheckConstraint("attempts >= 0", name="attempts_nonnegative"),
    )
    op.create_index(
        "ix_price_alert_emails_due",
        "price_alert_emails",
        ["next_attempt_at"],
        postgresql_where=sa.text("status = 'pending'"),
    )


def downgrade() -> None:
    if op.get_bind().scalar(
        sa.text(
            "SELECT EXISTS (SELECT 1 FROM price_alert_emails) OR EXISTS (SELECT 1 FROM users WHERE price_alert_emails)"
        )
    ):
        raise RuntimeError(
            "Archive price alert email preferences and deliveries before downgrading."
        )
    op.drop_table("price_alert_emails")
    op.drop_column("users", "price_alert_emails")
