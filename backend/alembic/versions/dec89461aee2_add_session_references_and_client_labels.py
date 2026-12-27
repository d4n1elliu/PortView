"""Give each sign-in a public reference and a short browser label."""

import sqlalchemy as sa
from alembic import op

revision = "dec89461aee2"
down_revision = "4626e1b04635"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "user_sessions",
        sa.Column("reference", sa.Uuid(), nullable=False, server_default=sa.func.gen_random_uuid()),
    )
    op.create_unique_constraint(op.f("uq_user_sessions_reference"), "user_sessions", ["reference"])
    op.add_column(
        "user_sessions",
        sa.Column("client_label", sa.String(48), nullable=False, server_default="Unknown browser"),
    )


def downgrade() -> None:
    op.drop_column("user_sessions", "client_label")
    op.drop_constraint(op.f("uq_user_sessions_reference"), "user_sessions", type_="unique")
    op.drop_column("user_sessions", "reference")
