"""Track catalogue revisions and keep archived securities for restoration."""

import sqlalchemy as sa
from alembic import op

revision = "4626e1b04635"
down_revision = "74a021f816de"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "securities", sa.Column("revision", sa.Integer(), nullable=False, server_default="1")
    )
    op.add_column("securities", sa.Column("archived_at", sa.DateTime(timezone=True)))


def downgrade() -> None:
    if op.get_bind().scalar(
        sa.text("SELECT EXISTS (SELECT 1 FROM securities WHERE archived_at IS NOT NULL)")
    ):
        raise RuntimeError("Restore archived securities before downgrading.")
    op.drop_column("securities", "archived_at")
    op.drop_column("securities", "revision")
