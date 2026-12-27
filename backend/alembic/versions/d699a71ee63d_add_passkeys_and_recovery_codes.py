"""Store passkeys, short-lived challenges and single-use recovery codes."""

import sqlalchemy as sa
from alembic import op

revision = "d699a71ee63d"
down_revision = "dec89461aee2"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column(
            "passkey_handle", sa.Uuid(), nullable=False, server_default=sa.func.gen_random_uuid()
        ),
    )
    op.create_unique_constraint(op.f("uq_users_passkey_handle"), "users", ["passkey_handle"])
    op.create_table(
        "passkeys",
        sa.Column("reference", sa.Uuid(), primary_key=True),
        sa.Column(
            "user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False
        ),
        sa.Column("label", sa.String(60), nullable=False),
        sa.Column("credential_id", sa.LargeBinary(), nullable=False, unique=True),
        sa.Column("public_key", sa.LargeBinary(), nullable=False),
        sa.Column("sign_count", sa.BigInteger(), nullable=False),
        sa.Column("last_used_at", sa.DateTime(timezone=True)),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
    )
    op.create_index(op.f("ix_passkeys_user_id"), "passkeys", ["user_id"])
    op.create_table(
        "passkey_challenges",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False
        ),
        sa.Column(
            "session_id", sa.String(36), sa.ForeignKey("user_sessions.id", ondelete="CASCADE")
        ),
        sa.Column("purpose", sa.String(16), nullable=False),
        sa.Column("target", sa.Uuid()),
        sa.Column("challenge", sa.LargeBinary(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index(op.f("ix_passkey_challenges_user_id"), "passkey_challenges", ["user_id"])
    op.create_table(
        "recovery_codes",
        sa.Column(
            "user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
        ),
        sa.Column("digest", sa.LargeBinary(), primary_key=True),
    )


def downgrade() -> None:
    op.execute("LOCK TABLE passkeys IN ACCESS EXCLUSIVE MODE")
    if op.get_bind().scalar(sa.text("SELECT EXISTS (SELECT 1 FROM passkeys)")):
        raise RuntimeError(
            "Cannot downgrade while accounts have two-factor authentication enabled."
        )
    op.drop_table("recovery_codes")
    op.drop_table("passkey_challenges")
    op.drop_table("passkeys")
    op.drop_constraint(op.f("uq_users_passkey_handle"), "users", type_="unique")
    op.drop_column("users", "passkey_handle")
