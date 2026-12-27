"""Remember welcome dismissal per account or shared sign-in."""

import sqlalchemy as sa
from alembic import op

revision = "f69bf681ae25"
down_revision = "f500275e8eec"
branch_labels = None
depends_on = None


def upgrade() -> None:
    for table in ("users", "user_sessions"):
        op.add_column(
            table,
            sa.Column("welcome_dismissed", sa.Boolean(), nullable=False, server_default=sa.false()),
        )


def downgrade() -> None:
    op.drop_column("user_sessions", "welcome_dismissed")
    op.drop_column("users", "welcome_dismissed")
