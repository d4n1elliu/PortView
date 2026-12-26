"""Retain individually voided trades for audit and import review."""

import sqlalchemy as sa
from alembic import op

revision = "74a021f816de"
down_revision = "a39f8c91fe28"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("trades", sa.Column("voided_at", sa.DateTime(timezone=True)))


def downgrade() -> None:
    if op.get_bind().scalar(
        sa.text("SELECT EXISTS (SELECT 1 FROM trades WHERE voided_at IS NOT NULL)")
    ):
        raise RuntimeError("Downgrading would reactivate voided trades.")
    op.drop_column("trades", "voided_at")
