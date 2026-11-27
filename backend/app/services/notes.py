from datetime import timezone

from sqlalchemy import func, select

from backend.app.db.models import Fact, Message, NoteLine, TeamReply, WindowRequest
from backend.app.services.driver_notes import driver_note


def aware(value):
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value


def note_lines(session, delivery_id):
    return session.scalars(
        select(NoteLine)
        .where(NoteLine.delivery_id == delivery_id)
        .order_by(NoteLine.position, NoteLine.created_at)
    ).all()


def note_text(session, delivery_id) -> str:
    """The driver's note as one string, as the driver and customer pages show it."""
    return " · ".join(line.text for line in note_lines(session, delivery_id))


def add_line(session, delivery_id, text, fact=None):
    last = session.scalar(
        select(func.max(NoteLine.position)).where(NoteLine.delivery_id == delivery_id)
    )
    line = NoteLine(
        delivery_id=delivery_id,
        fact_id=fact.id if fact else None,
        text=text[:240],
        position=(last or 0) + 1,
    )
    session.add(line)
    return line


def line_for_fact(fact) -> str:
    """Format one confirmed fact as the driver reads it."""
    return driver_note([fact]) or fact.value.get("label", "")


def drop_lines_for_facts(session, fact_ids):
    if not fact_ids:
        return
    for line in session.scalars(select(NoteLine).where(NoteLine.fact_id.in_(fact_ids))):
        session.delete(line)


def stage(session, delivery) -> str:
    """Where the delivery stands for the office board."""
    if delivery.status == "delivered":
        return "delivered"
    messages = session.scalars(select(Message).where(Message.delivery_id == delivery.id)).all()
    if not messages:
        return "no_reply"
    facts = session.scalars(select(Fact).where(Fact.delivery_id == delivery.id)).all()
    offered = bool(delivery.offered_windows)
    open_facts = [
        f
        for f in facts
        if f.state in {"proposed", "invalid"}
        # Once times are offered, the customer's original time request waits on their choice.
        and not (f.kind == "delivery_window" and offered)
    ]
    request = session.scalar(
        select(WindowRequest.id).where(
            WindowRequest.delivery_id == delivery.id, WindowRequest.state == "pending"
        )
    )
    # A line staff write themselves after a reply counts as handling that reply.
    written = [
        aware(line.created_at) for line in note_lines(session, delivery.id) if line.fact_id is None
    ]
    # A reply that answers a message handles it; a holding reply ("we'll check") does not.
    answered = set(
        session.scalars(
            select(TeamReply.message_id).where(
                TeamReply.delivery_id == delivery.id, TeamReply.follow_up.is_(False)
            )
        ).all()
    )
    unresolved = any(
        m.ai_state in {"pending", "processing"}
        or (
            m.handled_at is None
            and m.id not in answered
            and not any(f.message_id == m.id for f in facts)
            and not any(at >= aware(m.received_at) for at in written)
        )
        for m in messages
    )
    if request or open_facts or unresolved:
        return "to_approve"
    if offered:
        return "waiting_customer"
    return "ready"
