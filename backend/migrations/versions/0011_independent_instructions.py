"""Allow several confirmed instructions of the same kind; keep one confirmed delivery window."""

import sqlalchemy as sa
from alembic import op

revision = "0011"
down_revision = "0010"
branch_labels = None
depends_on = None

WINDOW_ONLY = "state = 'confirmed' AND kind = 'delivery_window'"


def upgrade():
    op.drop_index("uq_current_confirmed_fact", table_name="facts")
    op.create_index(
        "uq_confirmed_delivery_window",
        "facts",
        ["delivery_id"],
        unique=True,
        sqlite_where=sa.text(WINDOW_ONLY),
        postgresql_where=sa.text(WINDOW_ONLY),
    )


def downgrade():
    op.drop_index("uq_confirmed_delivery_window", table_name="facts")
    op.create_index(
        "uq_current_confirmed_fact",
        "facts",
        ["delivery_id", "kind"],
        unique=True,
        sqlite_where=sa.text("state = 'confirmed'"),
        postgresql_where=sa.text("state = 'confirmed'"),
    )
