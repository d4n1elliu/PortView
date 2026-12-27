"""Link imported cash transfers to their batch and original CSV row."""

import sqlalchemy as sa
from alembic import op

revision = "c24820c9c797"
down_revision = "f69bf681ae25"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "import_batches",
        sa.Column("kind", sa.String(12), nullable=False, server_default="trades"),
    )
    op.create_check_constraint(
        op.f("ck_import_batches_kind_valid"), "import_batches", "kind IN ('trades', 'cash')"
    )
    op.add_column(
        "cash_transfers",
        sa.Column("import_batch_id", sa.Integer(), sa.ForeignKey("import_batches.id")),
    )
    op.add_column("cash_transfers", sa.Column("import_row", sa.Integer()))
    op.create_check_constraint(
        op.f("ck_cash_transfers_import_source"),
        "cash_transfers",
        "(import_batch_id IS NULL) = (import_row IS NULL) AND import_row >= 2",
    )
    op.create_index(
        "uq_cash_import_row",
        "cash_transfers",
        ["import_batch_id", "import_row"],
        unique=True,
        postgresql_where=sa.text("import_batch_id IS NOT NULL"),
    )


def downgrade() -> None:
    op.execute("LOCK TABLE import_batches, cash_transfers IN ACCESS EXCLUSIVE MODE")
    if op.get_bind().scalar(
        sa.text("SELECT EXISTS (SELECT 1 FROM import_batches WHERE kind = 'cash')")
    ):
        raise RuntimeError("Archive cash import history before downgrading.")
    op.drop_index("uq_cash_import_row", table_name="cash_transfers")
    op.drop_constraint(op.f("ck_cash_transfers_import_source"), "cash_transfers", type_="check")
    op.drop_column("cash_transfers", "import_row")
    op.drop_column("cash_transfers", "import_batch_id")
    op.drop_constraint(op.f("ck_import_batches_kind_valid"), "import_batches", type_="check")
    op.drop_column("import_batches", "kind")
