"""Add optional password recovery fields to existing accounts."""

import sqlalchemy as sa
from alembic import op

revision = "1cd973abc421"
down_revision = "0b5d37bc3660"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("users", sa.Column("reset_token_hash", sa.String(64), nullable=True))
    op.add_column("users", sa.Column("reset_expires_at", sa.DateTime(timezone=True), nullable=True))
    op.create_index("ix_users_reset_token_hash", "users", ["reset_token_hash"], unique=True)


def downgrade() -> None:
    op.drop_index("ix_users_reset_token_hash", table_name="users")
    op.drop_column("users", "reset_expires_at")
    op.drop_column("users", "reset_token_hash")
