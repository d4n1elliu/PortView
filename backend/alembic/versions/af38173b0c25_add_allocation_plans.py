"""Keep target allocations by currency and revision."""

import sqlalchemy as sa
from alembic import op

revision = "af38173b0c25"
down_revision = "09ac2ee391fb"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "allocation_plans",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("currency", sa.String(3), nullable=False),
        sa.Column("revision", sa.Integer(), nullable=False),
        sa.Column("targets", sa.JSON(), nullable=False),
        sa.Column("drift_limit_pp", sa.Numeric(5, 2), nullable=False),
        sa.Column("concentration_limit_pct", sa.Numeric(5, 2), nullable=False),
        sa.Column("recorded_by_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.UniqueConstraint("currency", "revision", name="uq_allocation_revision"),
        sa.CheckConstraint("revision > 0", name="positive_revision"),
        sa.CheckConstraint("drift_limit_pp > 0 AND drift_limit_pp <= 100", name="drift_range"),
        sa.CheckConstraint(
            "concentration_limit_pct > 0 AND concentration_limit_pct <= 100",
            name="concentration_range",
        ),
    )


def downgrade() -> None:
    if op.get_bind().scalar(sa.text("SELECT EXISTS (SELECT 1 FROM allocation_plans)")):
        raise RuntimeError("Archive allocation plans before removing their table.")
    op.drop_table("allocation_plans")
