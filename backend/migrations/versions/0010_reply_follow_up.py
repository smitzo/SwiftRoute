"""Mark team replies that leave work outstanding (a holding answer)."""

import sqlalchemy as sa
from alembic import op

revision = "0010"
down_revision = "0009"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "team_replies",
        sa.Column("follow_up", sa.Boolean, nullable=False, server_default=sa.false()),
    )


def downgrade():
    with op.batch_alter_table("team_replies") as batch:
        batch.drop_column("follow_up")
