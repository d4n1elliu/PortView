"""Keep account security events separate from the shared portfolio audit."""

import sqlalchemy as sa
from alembic import op

revision = "ba97151b80b3"
down_revision = "d699a71ee63d"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "security_events",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("kind", sa.String(32), nullable=False),
        sa.Column("method", sa.String(16)),
        sa.Column("client_label", sa.String(48), nullable=False),
        sa.Column("sessions_ended", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("new_browser", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("browser_digest", sa.LargeBinary()),
        sa.CheckConstraint(
            "kind IN ('signed_in', 'sign_in_failed', 'signed_out', 'sessions_revoked', "
            "'password_changed', 'password_reset', 'passkey_added', 'passkey_removed', "
            "'recovery_codes_replaced', 'two_factor_disabled')",
            name="kind_valid",
        ),
        sa.CheckConstraint(
            "method IN ('password', 'passkey', 'recovery_code')", name="method_valid"
        ),
        sa.CheckConstraint("sessions_ended >= 0", name="sessions_nonnegative"),
    )
    op.create_index(
        "ix_security_events_history", "security_events", ["user_id", "created_at", "id"]
    )
    op.create_index("ix_security_events_created_at", "security_events", ["created_at"])
    op.create_index(
        "ix_security_events_browser",
        "security_events",
        ["user_id", "browser_digest", "created_at"],
        postgresql_where=sa.text("browser_digest IS NOT NULL"),
    )


def downgrade() -> None:
    op.execute("LOCK TABLE security_events IN ACCESS EXCLUSIVE MODE")
    if op.get_bind().scalar(sa.text("SELECT EXISTS (SELECT 1 FROM security_events)")):
        raise RuntimeError("Archive security activity before removing its table.")
    op.drop_table("security_events")
