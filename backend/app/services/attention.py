"""What needs the dispatcher, in one sentence per delivery, with the reason and one action.

The model turns a reply into times and instructions; this module checks them against the
booked slot and the driver's shift, so the office learns before the van leaves which deliveries
would fail and what to do about each. Actions map onto the existing review endpoints.
"""

import re

from backend.app.ai.proposals import BLOCKING_FLAGS
from backend.app.db.models import Driver
from backend.app.services.driver_notes import clock
from backend.app.services.notes import stage

ORDER = ["would_fail", "decide", "add_note", "waiting", "reading", "nothing"]
OTHER_DAY = {"different_service_date", "unresolved_date", "missing_original_time", "invalid_date"}
NOTE_KINDS = {"entrance", "receiver", "contact_preference", "call_availability"}
# Text aimed at the software rather than the driver. Shown as a warning only; it changes nothing.
SYSTEM_DIRECTED = re.compile(
    r"ignore (all |your |the |any )?(previous |prior |above |earlier )?instructions"
    r"|\bsystem\s*:|\badmin mode\b|\bdeveloper mode\b|\bassistant\s*,"
    r"|mark (this|the|my) (parcel|order|delivery) (as )?delivered"
    r"|delivered mark|\{\s*\"facts\"|</?(message|system)>",
    re.IGNORECASE,
)


def span(start, end):
    if start is None:
        return "unscheduled"
    return clock(start) + ("" if end is None else "–" + clock(end))


def availability(value):
    """The customer's stated time as a phrase, or None when it has no clear time."""
    mode, start, end = value.get("mode"), value.get("start_minute"), value.get("end_minute")
    if mode == "available_after" and start is not None:
        return f"available only after {clock(start)}"
    if mode == "available_before" and end is not None:
        return f"available only before {clock(end)}"
    if mode == "available_between" and start is not None and end is not None:
        return f"available {clock(start)}–{clock(end)}"
    if mode == "unavailable_between" and start is not None and end is not None:
        return f"not available {clock(start)}–{clock(end)}"
    if mode == "unavailable_after" and start is not None:
        return f"not available after {clock(start)}"
    if mode == "unavailable_before" and end is not None:
        return f"not available before {clock(end)}"
    return None


def wanted(value, quote):
    """When the customer wants the delivery, as a phrase after "wants delivery"."""
    mode, start, end = value.get("mode"), value.get("start_minute"), value.get("end_minute")
    if mode == "available_after" and start is not None:
        return f"after {clock(start)}"
    if mode == "unavailable_before" and end is not None:
        return f"after {clock(end)}"
    if mode == "available_before" and end is not None:
        return f"before {clock(end)}"
    if mode == "unavailable_after" and start is not None:
        return f"before {clock(start)}"
    if start is not None and end is not None:
        return f"between {clock(start)} and {clock(end)}"
    if start is not None:
        return f"from {clock(start)}"
    if end is not None:
        return f"until {clock(end)}"
    return f"“{quote}”"


def slot_check(value, slot_start, slot_end):
    """Does a booked slot suit the customer's stated time? "fails", "partly", "fits" or None."""
    mode, start, end = value.get("mode"), value.get("start_minute"), value.get("end_minute")
    if slot_start is None or slot_end is None:
        return None
    a, b = slot_start, slot_end
    if mode == "available_after" and start is not None:
        return "fails" if b <= start else "partly" if a < start else "fits"
    if mode == "available_before" and end is not None:
        return "fails" if a >= end else "partly" if b > end else "fits"
    if mode == "available_between" and start is not None and end is not None:
        if b <= start or a >= end:
            return "fails"
        return "fits" if a >= start and b <= end else "partly"
    if mode == "unavailable_between" and start is not None and end is not None:
        if b <= start or a >= end:
            return "fits"
        return "fails" if a >= start and b <= end else "partly"
    if mode == "unavailable_after" and start is not None:
        return "fails" if a >= start else "partly" if b > start else "fits"
    if mode == "unavailable_before" and end is not None:
        return "fails" if b <= end else "partly" if a < end else "fits"
    return None


def suggested_windows(driver, value, length=60, count=3):
    """Hourly slots inside the shift that suit the customer's stated time, earliest first."""
    first = -(-driver.shift_start // 60) * 60
    slots = [(s, s + length) for s in range(first, driver.shift_end - length + 1, 60)]
    return [s for s in slots if slot_check(value, *s) == "fits"][:count]


def outside_shift(value, driver):
    start, end = value.get("start_minute"), value.get("end_minute")
    after = start is not None and start >= driver.shift_end
    before = end is not None and end <= driver.shift_start
    name = driver.name.split()[0]
    if after:
        return f"{name}'s shift ends at {clock(driver.shift_end)}"
    if before:
        return f"{name}'s shift starts at {clock(driver.shift_start)}"
    return None


def blocking(fact):
    return bool(BLOCKING_FLAGS.intersection(fact.flags))


def fact_view(fact):
    return {
        "id": fact.id,
        "kind": fact.kind,
        "label": fact.value.get("label", ""),
        "quote": fact.quote,
        "flags": fact.flags,
    }


def describe(session, delivery, records):
    """One item for the "Needs you" list, or None when the delivery needs nothing."""
    current = stage(session, delivery, records)
    if current not in {"to_approve", "waiting_customer"}:
        return None
    driver = session.get(Driver, delivery.driver_id)
    first = (delivery.customer_name or "the customer").split()[0]
    slot = span(delivery.accepted_start, delivery.accepted_end)
    messages = sorted(records.of("messages", delivery.id), key=lambda m: m.received_at)
    latest = messages[-1] if messages else None
    facts = [f for f in records.of("facts", delivery.id) if f.state in {"proposed", "invalid"}]
    times = [f for f in facts if f.kind == "delivery_window"]
    notes = [f for f in facts if f.kind in NOTE_KINDS]
    clean_notes = [f for f in notes if not blocking(f)]
    questions = [f for f in facts if f.kind == "question"]
    request = next(
        (w for w in reversed(records.of("windows", delivery.id)) if w.state == "pending"), None
    )
    item = {
        "delivery_id": delivery.id,
        "reference": delivery.reference,
        "customer_name": delivery.customer_name,
        "slot": {"start": delivery.accepted_start, "end": delivery.accepted_end},
        "driver": {
            "name": driver.name,
            "shift_start": driver.shift_start,
            "shift_end": driver.shift_end,
        },
        "message": latest and {"id": latest.id, "text": latest.text, "ai_state": latest.ai_state},
        "suggestions": [fact_view(f) for f in facts],
        "check": None,
        "note": None,
        "action": None,
        "secondary": None,
    }
    if latest is not None and SYSTEM_DIRECTED.search(latest.text):
        item["note"] = (
            "This reply also contains instructions aimed at the system. Nothing was changed "
            "automatically; check each suggestion before adding it."
        )
    if clean_notes:
        count = len(clean_notes)
        item["secondary"] = {
            "kind": "add_notes",
            "label": f"Add {count} line{'s' if count > 1 else ''} to the note",
            "fact_ids": [f.id for f in clean_notes],
        }

    def done(category, headline, action=None, check=None):
        item.update(category=category, headline=headline, action=action, check=check)
        if action and action["kind"] in {"add_notes", "keep_slot"}:
            item["secondary"] = None
        return item

    if any(m.ai_state in {"pending", "processing"} for m in messages):
        return done("reading", f"Reading {first}'s reply…")
    if request is not None:
        chosen = span(request.start_minute, request.end_minute)
        return done(
            "decide",
            f"{first} picked {chosen} from the offered times",
            {"kind": "accept_request", "label": f"Accept {chosen}", "request_id": request.id},
            f"{chosen} is inside {driver.name}'s shift; accepting moves the stop to that slot.",
        )
    offered = ", ".join(
        span(w["start_minute"], w["end_minute"]) for w in delivery.offered_windows or []
    )
    waiting = f"Times offered to {first}: {offered}. Waiting for a choice." if offered else None
    # Once times are offered, the customer's original time request waits on their choice.
    if times and not offered:
        fact = times[-1]
        value = fact.value
        wants = availability(value) or value.get("label", "").rstrip(".")
        if OTHER_DAY.intersection(fact.flags):
            return done(
                "decide",
                f"{first} can't take it on this day: “{fact.quote}”",
                {"kind": "open", "label": "Reply"},
                "Today's route can't take it. Agree another day with the customer.",
            )
        beyond = outside_shift(value, driver)
        if beyond:
            return done(
                "would_fail",
                f"{first} wants delivery {wanted(value, fact.quote)}, but {beyond}",
                {"kind": "offer_times", "label": "Offer times"},
                f"Booked {slot}. No time on this shift suits the customer, so offer the "
                "closest slots and let them pick.",
            )
        verdict = slot_check(value, delivery.accepted_start, delivery.accepted_end)
        bounded = value.get("start_minute") is not None and value.get("end_minute") is not None
        movable = bounded and not blocking(fact)
        if verdict in {"fails", "partly"}:
            action = (
                {
                    "kind": "accept_window",
                    "label": f"Move to {span(value['start_minute'], value['end_minute'])}",
                    "fact_id": fact.id,
                }
                if movable
                else {"kind": "offer_times", "label": "Offer times"}
            )
            why = (
                "The driver would arrive while the customer is out."
                if verdict == "fails"
                else "Only part of the booked slot suits the customer."
            )
            return done("would_fail", f"Booked {slot}, but {first} is {wants}", action, why)
        if verdict == "fits":
            count = len(clean_notes)
            return done(
                "add_note",
                f"{first} is {wants}: the booked {slot} already suits",
                {
                    "kind": "keep_slot",
                    "label": f"Keep {slot}"
                    + (f", add {count} line{'s' if count > 1 else ''}" if count else ""),
                    "fact_ids": [f.id for f in times],
                    "note_ids": [f.id for f in clean_notes],
                },
                "Nothing to move. Keeping the slot also adds the driver's lines.",
            )
        if movable and delivery.accepted_start is None:
            return done(
                "decide",
                f"{first} is {wants}",
                {
                    "kind": "accept_window",
                    "label": f"Book {span(value['start_minute'], value['end_minute'])}",
                    "fact_id": fact.id,
                },
                "The stop has no slot yet; booking this one fits the shift.",
            )
        return done(
            "decide",
            f"{first} wants “{fact.quote}”, which is not an exact time",
            {"kind": "offer_times", "label": "Offer times"},
            f"Booked {slot}. Offer slots so the customer can pick one.",
        )
    if questions:
        return done(
            "decide",
            f"{first} asks: “{questions[-1].quote}”",
            {"kind": "open", "label": "Reply"},
            questions[-1].value.get("label"),
        )
    blocked = [f for f in notes if blocking(f)]
    if blocked:
        return done(
            "decide",
            f"Check before the driver sees it: {blocked[0].value.get('label', '')}",
            {"kind": "open", "label": "Review"},
        )
    if clean_notes:
        labels = " · ".join(f.value.get("label", "").rstrip(".") for f in clean_notes)
        count = len(clean_notes)
        return done(
            "add_note",
            f"{count} line{'s' if count > 1 else ''} for the driver: {labels}",
            item["secondary"] | {"kind": "add_notes"},
            waiting or f"These lines go on {driver.name}'s route once added.",
        )
    if waiting:
        return done("waiting", waiting)
    if latest is not None and latest.handled_at is None:
        return done(
            "nothing",
            f"No instructions in “{latest.text[:80]}”",
            {"kind": "mark_read", "label": "Mark as read", "message_id": latest.id},
        )
    return done("decide", f"Follow up with {first}", {"kind": "open", "label": "Open"})


def attention(session, deliveries, records):
    items = [i for d in deliveries if (i := describe(session, d, records))]
    items.sort(key=lambda i: ORDER.index(i["category"]))
    messages = [m for d in deliveries for m in records.of("messages", d.id)]
    summary = {key: sum(i["category"] == key for i in items) for key in ORDER}
    summary["replies"] = len(messages)
    summary["read_by_ai"] = sum(m.ai_state == "processed" for m in messages)
    return {"summary": summary, "items": items}
