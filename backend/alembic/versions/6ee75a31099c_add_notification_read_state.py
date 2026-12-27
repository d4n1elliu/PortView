"""Keep inbox read status on its source event."""

import sqlalchemy as sa
from alembic import op

revision = "6ee75a31099c"
down_revision = "08cdc19e5eb8"
branch_labels = None
depends_on = None

TABLES = ("portfolio_alerts", "report_deliveries", "security_events")


def upgrade() -> None:
    # Historical items stay visible without generating an unread backlog.
    for table in TABLES:
        op.add_column(
            table, sa.Column("is_read", sa.Boolean(), nullable=False, server_default=sa.true())
        )
        op.alter_column(table, "is_read", server_default=sa.false())

    # Earlier watchlist alerts only have a closing date.
    op.add_column("price_alerts", sa.Column("created_at", sa.DateTime(timezone=True)))
    op.alter_column("price_alerts", "created_at", server_default=sa.func.now())


def downgrade() -> None:
    op.drop_column("price_alerts", "created_at")
    for table in reversed(TABLES):
        op.drop_column(table, "is_read")
