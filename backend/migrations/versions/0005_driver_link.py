"""Give each driver a link of their own."""

import sqlalchemy as sa
from alembic import op

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("drivers", sa.Column("access_token", sa.String(80), nullable=True))
    op.create_index("uq_driver_access_token", "drivers", ["access_token"], unique=True)


def downgrade():
    op.drop_index("uq_driver_access_token", table_name="drivers")
    with op.batch_alter_table("drivers") as batch:
        batch.drop_column("access_token")
