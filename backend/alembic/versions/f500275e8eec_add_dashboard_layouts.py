"""Store personal chart layouts and saved view shortcuts."""

import sqlalchemy as sa
from alembic import op

revision = "f500275e8eec"
down_revision = "618f9ac5adf8"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "dashboard_layouts",
        sa.Column(
            "user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
        ),
        sa.Column("charts", sa.ARRAY(sa.String(32)), nullable=True),
        sa.Column("revision", sa.Integer(), server_default="1", nullable=False),
        sa.CheckConstraint("revision > 0", name="positive_revision"),
    )
    op.create_table(
        "dashboard_pins",
        sa.Column(
            "view_id",
            sa.Uuid(),
            sa.ForeignKey("saved_views.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.CheckConstraint("position BETWEEN 1 AND 4", name="position_valid"),
    )


def downgrade() -> None:
    op.execute("LOCK TABLE dashboard_layouts, dashboard_pins IN ACCESS EXCLUSIVE MODE")
    if op.get_bind().scalar(
        sa.text(
            "SELECT EXISTS (SELECT 1 FROM dashboard_layouts WHERE charts IS NOT NULL) "
            "OR EXISTS (SELECT 1 FROM dashboard_pins)"
        )
    ):
        raise RuntimeError("Restore dashboard defaults and remove pins before downgrading.")
    op.drop_table("dashboard_pins")
    op.drop_table("dashboard_layouts")
