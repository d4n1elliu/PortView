"""Track imported income payments and their source rows."""

import sqlalchemy as sa
from alembic import op

revision = "f4f2a549e1d2"
down_revision = "c24820c9c797"
branch_labels = None
depends_on = None


def _replace_kinds(condition: str) -> None:
    name = op.f("ck_import_batches_kind_valid")
    op.drop_constraint(name, "import_batches", type_="check")
    op.create_check_constraint(name, "import_batches", condition)


def upgrade() -> None:
    _replace_kinds("kind IN ('trades', 'cash', 'income')")
    op.add_column(
        "income_payments",
        sa.Column("import_batch_id", sa.Integer(), sa.ForeignKey("import_batches.id")),
    )
    op.add_column("income_payments", sa.Column("import_row", sa.Integer()))
    op.create_check_constraint(
        op.f("ck_income_payments_import_source"),
        "income_payments",
        "(import_batch_id IS NULL) = (import_row IS NULL) AND import_row >= 2",
    )
    op.create_index(
        "uq_income_import_row",
        "income_payments",
        ["import_batch_id", "import_row"],
        unique=True,
        postgresql_where=sa.text("import_batch_id IS NOT NULL"),
    )


def downgrade() -> None:
    op.execute("LOCK TABLE import_batches, income_payments IN ACCESS EXCLUSIVE MODE")
    if op.get_bind().scalar(
        sa.text("SELECT EXISTS (SELECT 1 FROM import_batches WHERE kind = 'income')")
    ):
        raise RuntimeError("Archive income import history before downgrading.")
    op.drop_index("uq_income_import_row", table_name="income_payments")
    op.drop_constraint(op.f("ck_income_payments_import_source"), "income_payments", type_="check")
    op.drop_column("income_payments", "import_row")
    op.drop_column("income_payments", "import_batch_id")
    _replace_kinds("kind IN ('trades', 'cash')")
