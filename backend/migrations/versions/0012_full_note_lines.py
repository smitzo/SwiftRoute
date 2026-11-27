"""Store note lines in full: a cut-off line could drop its condition."""

import sqlalchemy as sa
from alembic import op

revision = "0012"
down_revision = "0011"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("note_lines") as batch:
        batch.alter_column(
            "text", type_=sa.Text(), existing_type=sa.String(240), existing_nullable=False
        )


def downgrade():
    with op.batch_alter_table("note_lines") as batch:
        batch.alter_column(
            "text", type_=sa.String(240), existing_type=sa.Text(), existing_nullable=False
        )
