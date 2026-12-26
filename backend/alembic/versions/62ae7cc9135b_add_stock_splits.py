"""Record issuer splits and the unit basis of incoming prices."""

import sqlalchemy as sa
from alembic import op

revision = "62ae7cc9135b"
down_revision = "d9b28a2ae0e1"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("prices", sa.Column("adjusted_through", sa.Date()))
    op.create_table(
        "stock_splits",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("security_id", sa.Integer(), sa.ForeignKey("securities.id"), nullable=False),
        sa.Column("effective_date", sa.Date(), nullable=False),
        sa.Column("new_units", sa.Integer(), nullable=False),
        sa.Column("old_units", sa.Integer(), nullable=False),
        sa.Column("legacy_adjusted_from", sa.Date()),
        sa.Column("recorded_by_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.Column("reversed_at", sa.DateTime(timezone=True)),
        sa.Column("reversed_by_id", sa.Integer(), sa.ForeignKey("users.id")),
        sa.Column("reversal_reason", sa.String(500)),
        sa.CheckConstraint(
            "new_units > 0 AND old_units > 0 AND new_units <> old_units", name="ratio"
        ),
        sa.CheckConstraint("legacy_adjusted_from < effective_date", name="legacy_cutoff"),
    )
    op.create_index(
        "uq_active_split_date",
        "stock_splits",
        ["security_id", "effective_date"],
        unique=True,
        postgresql_where=sa.text("reversed_at IS NULL"),
    )


def downgrade() -> None:
    if op.get_bind().scalar(
        sa.text("SELECT EXISTS (SELECT 1 FROM stock_splits WHERE reversed_at IS NULL)")
    ):
        raise RuntimeError("Active stock splits must be reconciled before downgrading.")
    op.drop_table("stock_splits")
    op.drop_column("prices", "adjusted_through")
