"""Remember the name a visitor gave when starting an example as the dispatcher."""

import sqlalchemy as sa
from alembic import op

revision = "0007"
down_revision = "0006"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("runs", sa.Column("staff_name", sa.String(60), nullable=True))


def downgrade():
    with op.batch_alter_table("runs") as batch:
        batch.drop_column("staff_name")
