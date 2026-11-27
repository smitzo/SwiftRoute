"""Replies from the delivery team to a customer, drafted by AI or written by staff."""

import sqlalchemy as sa
from alembic import op

revision = "0008"
down_revision = "0007"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "team_replies",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column(
            "delivery_id", sa.String(32), sa.ForeignKey("deliveries.id"), nullable=False, index=True
        ),
        sa.Column("message_id", sa.String(32), sa.ForeignKey("messages.id"), nullable=True),
        sa.Column("text", sa.Text, nullable=False),
        sa.Column("origin", sa.String(20), nullable=False),
        sa.Column("sent_at", sa.DateTime(timezone=True), nullable=False),
    )


def downgrade():
    op.drop_table("team_replies")
