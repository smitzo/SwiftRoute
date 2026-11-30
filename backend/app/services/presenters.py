from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from sqlalchemy import select

from backend.app.db.models import Driver, Run, WindowRequest
from backend.app.services.notes import DeliveryRecords, note_text


def iso(value):
    if value is None:
        return None
    return (
        value.replace(tzinfo=timezone.utc).isoformat()
        if value.tzinfo is None
        else value.isoformat()
    )


def fact_view(fact):
    return {
        "id": fact.id,
        "message_id": fact.message_id,
        "kind": fact.kind,
        "value": fact.value,
        "quote": fact.quote,
        "flags": fact.flags,
        "state": fact.state,
        "origin": fact.origin,
    }


def example_now(run):
    """The example's current time: the real local time, shifted by its demo clock if any."""
    offset = timedelta(minutes=run.clock_offset_minutes or 0)
    return datetime.now(ZoneInfo(run.timezone)) + offset


def is_late(run, delivery, now=None) -> bool:
    """Not delivered and its accepted window has ended, in the example's local time."""
    if delivery.status == "delivered" or delivery.accepted_end is None:
        return False
    now = now or example_now(run)
    today = now.date().isoformat()
    if today != run.service_date:
        return today > run.service_date
    return now.hour * 60 + now.minute > delivery.accepted_end


def delivery_view(session, delivery, records=None):
    """The office's view of one delivery; the board passes records loaded for the whole day."""
    driver = session.get(Driver, delivery.driver_id)
    run = session.get(Run, delivery.run_id)
    records = records or DeliveryRecords(session, [delivery.id])
    facts = [f for f in records.of("facts", delivery.id) if f.state == "confirmed"]
    windows = records.of("windows", delivery.id)
    lines = records.of("lines", delivery.id)
    return {
        "id": delivery.id,
        "reference": delivery.reference,
        "customer_name": delivery.customer_name,
        "address": delivery.address,
        "neighborhood": delivery.neighborhood,
        "status": delivery.status,
        "late": is_late(run, delivery),
        "planned_start": delivery.planned_start,
        "planned_end": delivery.planned_end,
        "accepted_start": delivery.accepted_start,
        "accepted_end": delivery.accepted_end,
        "position": delivery.position,
        "service_date": run.service_date,
        "timezone": run.timezone,
        "driver": {
            "id": driver.id,
            "name": driver.name,
            "city": driver.city,
            "shift_start": driver.shift_start,
            "shift_end": driver.shift_end,
        },
        "confirmed_facts": [fact_view(fact) for fact in facts],
        "driver_note": " · ".join(line.text for line in lines),
        "note_lines": [
            {"id": line.id, "text": line.text, "fact_id": line.fact_id} for line in lines
        ],
        "clarification": delivery.clarification,
        "offered_windows": delivery.offered_windows,
        "window_requests": [
            {
                "id": w.id,
                "start_minute": w.start_minute,
                "end_minute": w.end_minute,
                "state": w.state,
            }
            for w in windows
        ],
    }


def customer_view(session, delivery):
    """What the customer's page shows, and nothing more: no internal IDs, driver shift hours,
    evidence quotes or interpretation status."""
    run = session.get(Run, delivery.run_id)
    requests = session.scalars(
        select(WindowRequest)
        .where(WindowRequest.delivery_id == delivery.id)
        .order_by(WindowRequest.created_at)
    ).all()
    from backend.app.services.route import route_progress

    return {
        "reference": delivery.reference,
        "customer_name": delivery.customer_name,
        "address": delivery.address,
        "neighborhood": delivery.neighborhood,
        "status": delivery.status,
        "service_date": run.service_date,
        # The office's timezone, so "today" means the delivery day wherever the customer is.
        "timezone": run.timezone,
        "accepted_start": delivery.accepted_start,
        "accepted_end": delivery.accepted_end,
        "late": is_late(run, delivery),
        "driver_note": note_text(session, delivery.id),
        "clarification": delivery.clarification,
        "offered_windows": delivery.offered_windows,
        "window_requests": [
            {"start_minute": w.start_minute, "end_minute": w.end_minute, "state": w.state}
            for w in requests
        ],
        "progress": route_progress(session, delivery),
    }


def customer_message_view(message):
    return {
        "id": message.id,
        "text": message.text,
        "source": message.source,
        "received_at": iso(message.received_at),
    }
