"""Store personal health alert preferences, breaches and email delivery state."""

import sqlalchemy as sa
from alembic import op

revision = "08cdc19e5eb8"
down_revision = "ba97151b80b3"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "health_alert_preferences",
        sa.Column(
            "user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
        ),
        sa.Column("drawdown_limit_pct", sa.Numeric(5, 2), nullable=False, server_default="10"),
        sa.Column("email_kinds", sa.ARRAY(sa.String(24)), nullable=False, server_default="{}"),
        sa.Column("checked_on", sa.Date()),
        sa.CheckConstraint("drawdown_limit_pct BETWEEN 0.01 AND 100", name="drawdown_limit_valid"),
    )
    op.create_table(
        "portfolio_alerts",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "user_id",
            sa.Integer(),
            sa.ForeignKey("health_alert_preferences.user_id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("alert_key", sa.String(96), nullable=False),
        sa.Column("details", sa.JSON(), nullable=False),
        sa.Column("opened_on", sa.Date(), nullable=False),
        sa.Column("last_seen_on", sa.Date(), nullable=False),
        sa.Column("resolved_on", sa.Date()),
        sa.Column("awaiting_data", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("email_status", sa.String(12), nullable=False, server_default="off"),
        sa.Column("batch_id", sa.Uuid()),
        sa.Column("attempts", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("next_attempt_at", sa.DateTime(timezone=True)),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.CheckConstraint(
            "opened_on <= last_seen_on AND (resolved_on IS NULL OR last_seen_on <= resolved_on)",
            name="dates_valid",
        ),
        sa.CheckConstraint(
            "email_status IN ('off', 'pending', 'sent', 'failed', 'cancelled')",
            name="email_status_valid",
        ),
        sa.CheckConstraint("attempts >= 0", name="attempts_valid"),
        sa.CheckConstraint(
            "email_status != 'pending' OR (batch_id IS NOT NULL AND resolved_on IS NULL "
            "AND next_attempt_at IS NOT NULL)",
            name="pending_valid",
        ),
    )
    op.create_index("ix_portfolio_alerts_history", "portfolio_alerts", ["user_id", "id"])
    op.create_index(
        "uq_portfolio_alerts_active",
        "portfolio_alerts",
        ["user_id", "alert_key"],
        unique=True,
        postgresql_where=sa.text("resolved_on IS NULL"),
    )
    op.create_index(
        "ix_portfolio_alerts_due",
        "portfolio_alerts",
        ["next_attempt_at"],
        postgresql_where=sa.text("email_status = 'pending'"),
    )


def downgrade() -> None:
    op.execute("LOCK TABLE health_alert_preferences, portfolio_alerts IN ACCESS EXCLUSIVE MODE")
    if op.get_bind().scalar(
        sa.text(
            "SELECT EXISTS (SELECT 1 FROM health_alert_preferences "
            "WHERE drawdown_limit_pct <> 10 OR cardinality(email_kinds) > 0) "
            "OR EXISTS (SELECT 1 FROM portfolio_alerts)"
        )
    ):
        raise RuntimeError(
            "Archive portfolio health alerts and custom settings before downgrading."
        )
    op.drop_table("portfolio_alerts")
    op.drop_table("health_alert_preferences")
