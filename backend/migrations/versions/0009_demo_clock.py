"""Let an example day run on a demo clock when it is created outside working hours."""

import sqlalchemy as sa
from alembic import op

revision = "0009"
down_revision = "0008"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("runs", sa.Column("clock_offset_minutes", sa.Integer, nullable=True))


def downgrade():
    with op.batch_alter_table("runs") as batch:
        batch.drop_column("clock_offset_minutes")
