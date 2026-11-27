"""Give facts confirmed before note lines existed (before 0006) their line in the driver's note."""

from datetime import datetime, timezone
from types import SimpleNamespace
from uuid import uuid4

import sqlalchemy as sa
from alembic import op

from backend.app.services.driver_notes import driver_note

revision = "0013"
down_revision = "0012"
branch_labels = None
depends_on = None

facts = sa.table(
    "facts",
    sa.column("id", sa.String),
    sa.column("delivery_id", sa.String),
    sa.column("kind", sa.String),
    sa.column("value", sa.JSON),
    sa.column("state", sa.String),
    sa.column("created_at", sa.DateTime),
)
note_lines = sa.table(
    "note_lines",
    sa.column("id", sa.String),
    sa.column("delivery_id", sa.String),
    sa.column("fact_id", sa.String),
    sa.column("text", sa.Text),
    sa.column("position", sa.Integer),
    sa.column("created_at", sa.DateTime),
)


def backfill(bind) -> int:
    """Add a note line for each confirmed instruction that has none. Returns lines added."""
    linked = set(
        bind.execute(
            sa.select(note_lines.c.fact_id).where(note_lines.c.fact_id.is_not(None))
        ).scalars()
    )
    positions = dict(
        bind.execute(
            sa.select(note_lines.c.delivery_id, sa.func.max(note_lines.c.position)).group_by(
                note_lines.c.delivery_id
            )
        ).all()
    )
    rows = bind.execute(
        sa.select(facts)
        .where(
            facts.c.state == "confirmed",
            facts.c.kind.not_in(["delivery_window", "question"]),
        )
        .order_by(facts.c.created_at)
    ).all()
    added = 0
    for row in rows:
        if row.id in linked:
            continue
        fact = SimpleNamespace(kind=row.kind, value=row.value or {}, state="confirmed")
        text = driver_note([fact]) or (row.value or {}).get("label", "")
        if not text:
            continue
        position = (positions.get(row.delivery_id) or 0) + 1
        positions[row.delivery_id] = position
        bind.execute(
            note_lines.insert().values(
                id=uuid4().hex,
                delivery_id=row.delivery_id,
                fact_id=row.id,
                text=text,
                position=position,
                created_at=datetime.now(timezone.utc),
            )
        )
        added += 1
    return added


def upgrade():
    backfill(op.get_bind())


def downgrade():
    # The lines are ordinary note lines now; removing them would empty drivers' notes again.
    pass
