from collections import defaultdict
from datetime import timezone

from sqlalchemy import func, select

from backend.app.db.models import Fact, Message, NoteLine, TeamReply, WindowRequest
from backend.app.services.driver_notes import driver_note


class DeliveryRecords:
    """The rows stage() and delivery_view() read, for a set of deliveries.

    Each kind is loaded on first use with one query for all the deliveries, so the office
    board costs a handful of queries however many deliveries the day has, and a single
    delivery loads only what it needs.
    """

    QUERIES = {
        "messages": lambda ids: select(Message).where(Message.delivery_id.in_(ids)),
        "facts": lambda ids: (
            select(Fact).where(Fact.delivery_id.in_(ids)).order_by(Fact.created_at)
        ),
        "windows": lambda ids: (
            select(WindowRequest)
            .where(WindowRequest.delivery_id.in_(ids))
            .order_by(WindowRequest.created_at)
        ),
        "lines": lambda ids: (
            select(NoteLine)
            .where(NoteLine.delivery_id.in_(ids))
            .order_by(NoteLine.position, NoteLine.created_at)
        ),
        "replies": lambda ids: (
            select(TeamReply)
            .where(TeamReply.delivery_id.in_(ids), TeamReply.message_id.is_not(None))
            .order_by(TeamReply.sent_at)
        ),
    }

    def __init__(self, session, delivery_ids):
        self.session = session
        self.ids = list(delivery_ids)
        self.loaded = {}

    def of(self, kind, delivery_id):
        if kind not in self.loaded:
            grouped = defaultdict(list)
            for row in self.session.scalars(self.QUERIES[kind](self.ids)):
                grouped[row.delivery_id].append(row)
            self.loaded[kind] = grouped
        return self.loaded[kind].get(delivery_id, [])


def aware(value):
    """SQLite returns naive UTC datetimes; PostgreSQL returns aware ones."""
    return value.replace(tzinfo=timezone.utc) if value and value.tzinfo is None else value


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
        # Never shortened: the end of a line often carries its condition.
        text=text,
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


def stage(session, delivery, records=None) -> str:
    """Where the delivery stands for the office board."""
    if delivery.status == "delivered":
        return "delivered"
    records = records or DeliveryRecords(session, [delivery.id])
    messages = records.of("messages", delivery.id)
    if not messages:
        return "no_reply"
    facts = records.of("facts", delivery.id)
    offered = bool(delivery.offered_windows)
    open_facts = [
        f
        for f in facts
        if f.state in {"proposed", "invalid"}
        # Once times are offered, the customer's original time request waits on their choice.
        and not (f.kind == "delivery_window" and offered)
    ]
    request = any(w.state == "pending" for w in records.of("windows", delivery.id))
    # A line staff write themselves after a reply counts as handling that reply.
    written = [
        aware(line.created_at) for line in records.of("lines", delivery.id) if line.fact_id is None
    ]
    # The latest reply to each message decides: an answer handles it, while a holding reply
    # ("we'll check and get back to you") is outstanding work even if the message has facts.
    latest_reply = {}
    for reply in records.of("replies", delivery.id):
        latest_reply[reply.message_id] = reply
    answered = {mid for mid, reply in latest_reply.items() if not reply.follow_up}
    by_id = {m.id: m for m in messages}
    follow_ups = any(
        reply.follow_up
        and not (
            by_id.get(mid)
            and by_id[mid].handled_at
            and aware(by_id[mid].handled_at) > aware(reply.sent_at)
        )
        for mid, reply in latest_reply.items()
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
    if request or open_facts or unresolved or follow_ups:
        return "to_approve"
    if offered:
        return "waiting_customer"
    return "ready"
