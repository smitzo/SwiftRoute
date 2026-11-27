"""Initial versioned delivery/review schema."""

import sqlalchemy as sa
from alembic import op

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "runs",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column("staff_token_hash", sa.String(64), nullable=False, unique=True),
        sa.Column("service_date", sa.String(10), nullable=False),
        sa.Column("timezone", sa.String(64), nullable=False),
        sa.Column("calls_used", sa.Integer, nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_table(
        "drivers",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column("run_id", sa.String(32), sa.ForeignKey("runs.id"), nullable=False, index=True),
        sa.Column("name", sa.String(80), nullable=False),
        sa.Column("city", sa.String(80), nullable=False),
        sa.Column("shift_start", sa.Integer, nullable=False),
        sa.Column("shift_end", sa.Integer, nullable=False),
        sa.CheckConstraint("shift_start >= 0 AND shift_end <= 1440 AND shift_end > shift_start"),
    )
    op.create_table(
        "deliveries",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column("run_id", sa.String(32), sa.ForeignKey("runs.id"), nullable=False, index=True),
        sa.Column(
            "driver_id", sa.String(32), sa.ForeignKey("drivers.id"), nullable=False, index=True
        ),
        sa.Column("reference", sa.String(30), nullable=False),
        sa.Column("customer_name", sa.String(80), nullable=False),
        sa.Column("address", sa.String(240), nullable=False),
        sa.Column("neighborhood", sa.String(80), nullable=False),
        sa.Column("customer_token", sa.String(80), nullable=False, unique=True),
        sa.Column("planned_start", sa.Integer),
        sa.Column("planned_end", sa.Integer),
        sa.Column("accepted_start", sa.Integer),
        sa.Column("accepted_end", sa.Integer),
        sa.Column("position", sa.Integer, nullable=False),
        sa.Column("status", sa.String(24), nullable=False),
        sa.Column("offered_windows", sa.JSON, nullable=False),
        sa.Column("clarification", sa.Text),
        sa.Column("calls_used", sa.Integer, nullable=False),
        sa.UniqueConstraint("run_id", "reference"),
        sa.CheckConstraint("status IN ('out_for_delivery', 'delivered')"),
    )
    op.create_table(
        "messages",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column(
            "delivery_id", sa.String(32), sa.ForeignKey("deliveries.id"), nullable=False, index=True
        ),
        sa.Column("submission_id", sa.String(64), nullable=False),
        sa.Column("text", sa.Text, nullable=False),
        sa.Column("source", sa.String(20), nullable=False),
        sa.Column("received_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("original_sent_at", sa.DateTime(timezone=True)),
        sa.Column("ai_state", sa.String(24), nullable=False),
        sa.Column("ai_detail", sa.String(200)),
        sa.UniqueConstraint("delivery_id", "submission_id"),
    )
    op.create_table(
        "facts",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column(
            "delivery_id", sa.String(32), sa.ForeignKey("deliveries.id"), nullable=False, index=True
        ),
        sa.Column(
            "message_id", sa.String(32), sa.ForeignKey("messages.id"), nullable=False, index=True
        ),
        sa.Column("kind", sa.String(32), nullable=False),
        sa.Column("value", sa.JSON, nullable=False),
        sa.Column("quote", sa.Text, nullable=False),
        sa.Column("flags", sa.JSON, nullable=False),
        sa.Column("state", sa.String(20), nullable=False),
        sa.Column("origin", sa.String(20), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("state IN ('proposed','confirmed','rejected','superseded','invalid')"),
    )
    op.create_table(
        "decisions",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column("fact_id", sa.String(32), sa.ForeignKey("facts.id"), nullable=False, index=True),
        sa.Column("action", sa.String(20), nullable=False),
        sa.Column("previous_value", sa.JSON, nullable=False),
        sa.Column("new_value", sa.JSON),
        sa.Column("reason", sa.Text, nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_table(
        "window_requests",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column(
            "delivery_id", sa.String(32), sa.ForeignKey("deliveries.id"), nullable=False, index=True
        ),
        sa.Column("start_minute", sa.Integer, nullable=False),
        sa.Column("end_minute", sa.Integer, nullable=False),
        sa.Column("state", sa.String(20), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "start_minute >= 0 AND end_minute <= 1440 AND end_minute > start_minute"
        ),
        sa.CheckConstraint("state IN ('pending','accepted','declined','follow_up')"),
    )
    op.create_table(
        "case_events",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column("run_id", sa.String(32), sa.ForeignKey("runs.id"), nullable=False, index=True),
        sa.Column("delivery_id", sa.String(32), sa.ForeignKey("deliveries.id")),
        sa.Column("kind", sa.String(60), nullable=False),
        sa.Column("payload", sa.JSON, nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )


def downgrade():
    for table in (
        "case_events",
        "decisions",
        "facts",
        "messages",
        "window_requests",
        "deliveries",
        "drivers",
        "runs",
    ):
        op.drop_table(table)
