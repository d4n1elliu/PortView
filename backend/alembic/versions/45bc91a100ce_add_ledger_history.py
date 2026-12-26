"""Track trade revisions, batch rollbacks and ledger activity."""

import sqlalchemy as sa
from alembic import op

revision = "45bc91a100ce"
down_revision = "1cd973abc421"
branch_labels = None
depends_on = None


def upgrade() -> None:
    for table in ("trades", "import_batches"):
        op.add_column(
            table, sa.Column("revision", sa.Integer(), nullable=False, server_default="1")
        )
    op.add_column("import_batches", sa.Column("rolled_back_at", sa.DateTime(timezone=True)))
    op.drop_constraint("uq_import_batches_file_hash", "import_batches", type_="unique")
    op.create_index(
        "uq_active_import_file",
        "import_batches",
        ["file_hash"],
        unique=True,
        postgresql_where=sa.text("rolled_back_at IS NULL"),
    )
    op.create_table(
        "ledger_events",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("actor_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("action", sa.String(32), nullable=False),
        sa.Column("entity_id", sa.Integer(), nullable=False),
        sa.Column("reason", sa.String(500)),
        sa.Column("before", sa.JSON()),
        sa.Column("after", sa.JSON()),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
    )


def downgrade() -> None:
    if op.get_bind().scalar(
        sa.text("SELECT EXISTS (SELECT 1 FROM import_batches WHERE rolled_back_at IS NOT NULL)")
    ):
        raise RuntimeError(
            "Downgrade would reactivate rolled-back trades. Reconcile archived batches first."
        )
    op.drop_table("ledger_events")
    op.drop_index("uq_active_import_file", table_name="import_batches")
    op.create_unique_constraint("uq_import_batches_file_hash", "import_batches", ["file_hash"])
    op.drop_column("import_batches", "rolled_back_at")
    for table in ("trades", "import_batches"):
        op.drop_column(table, "revision")
