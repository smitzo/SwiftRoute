"""Keep one current confirmed value for each delivery fact kind."""

import sqlalchemy as sa
from alembic import op

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None


def upgrade():
    op.create_index(
        "uq_current_confirmed_fact",
        "facts",
        ["delivery_id", "kind"],
        unique=True,
        sqlite_where=sa.text("state = 'confirmed'"),
        postgresql_where=sa.text("state = 'confirmed'"),
    )


def downgrade():
    op.drop_index("uq_current_confirmed_fact", table_name="facts")
