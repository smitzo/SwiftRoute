"""Let staff resolve messages and detect stalled interpretation."""

import sqlalchemy as sa
from alembic import op

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("messages", sa.Column("handled_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("messages", sa.Column("ai_claimed_at", sa.DateTime(timezone=True), nullable=True))


def downgrade():
    with op.batch_alter_table("messages") as batch:
        batch.drop_column("ai_claimed_at")
        batch.drop_column("handled_at")
