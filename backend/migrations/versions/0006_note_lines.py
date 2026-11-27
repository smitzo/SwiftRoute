"""Store the driver's note as ordered lines staff approved or wrote."""

import sqlalchemy as sa
from alembic import op

revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "note_lines",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column(
            "delivery_id", sa.String(32), sa.ForeignKey("deliveries.id"), nullable=False, index=True
        ),
        sa.Column("fact_id", sa.String(32), sa.ForeignKey("facts.id"), nullable=True),
        sa.Column("text", sa.String(240), nullable=False),
        sa.Column("position", sa.Integer, nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )


def downgrade():
    op.drop_table("note_lines")
