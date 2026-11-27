import re
from datetime import date, timezone
from zoneinfo import ZoneInfo

from sqlalchemy import select

from backend.app.db.models import Driver, Fact, Run
from backend.app.services.driver_notes import CONDITIONAL, receiver_line

BLOCKING_FLAGS = {
    "unsupported_quote",
    "outside_shift",
    "unbounded_window",
    "invalid_time",
    "missing_original_time",
    "different_service_date",
    "invalid_date",
    "negation_mismatch",
    "missing_receiver_condition",
    "unsupported_signature",
    "unsupported_contact_preference",
    "ambiguous_time",
    "unresolved_date",
}
SAME_DAY_WORDS = {"today", "tonight", "aaj"}
CLOCK = re.compile(r"^(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|a\.m\.?|p\.m\.?)?$")
CLOCK_NOISE = re.compile(
    r"\b(o'?clock|baje|bje|hrs|hours|ish|after|before|till|until|by|from|around|about)\b|~"
)


def resolve_clock(text, shift_start, shift_end, after=None):
    """Convert a time as written to local minutes, or None when it is not one clear time.

    Without AM/PM, an hour from 1 to 12 has two readings. Prefer the one after the range
    start, then the one inside the driver shift; otherwise leave it for staff.
    """
    cleaned = CLOCK_NOISE.sub("", text.casefold().translate(APOSTROPHES)).strip()
    if cleaned == "noon":
        return 720
    match = CLOCK.match(cleaned)
    if not match:
        return None
    hour, minute = int(match.group(1)), int(match.group(2) or 0)
    meridiem = (match.group(3) or "")[:1]
    if hour > 23 or minute > 59 or (meridiem and not 1 <= hour <= 12):
        return None
    if meridiem:
        return (hour % 12 + (12 if meridiem == "p" else 0)) * 60 + minute
    if hour == 0 or hour >= 13:
        return hour * 60 + minute
    readings = sorted({(hour % 12) * 60 + minute, (hour % 12 + 12) * 60 + minute})
    if after is not None:
        readings = [r for r in readings if r > after]
    if len(readings) == 1:
        return readings[0]
    in_shift = [r for r in readings if shift_start <= r <= shift_end]
    return in_shift[0] if len(in_shift) == 1 else None


def stored_value(model_value, driver):
    """Turn model output into the stored value; report times that need staff to resolve."""
    data = model_value.model_dump()
    start_text, end_text = data.pop("start_time"), data.pop("end_time")
    ambiguous = False
    start = end = None
    if start_text:
        start = resolve_clock(start_text, driver.shift_start, driver.shift_end)
        ambiguous |= start is None
    if end_text:
        end = resolve_clock(end_text, driver.shift_start, driver.shift_end, after=start)
        ambiguous |= end is None
    return {**data, "start_minute": start, "end_minute": end}, ambiguous


APOSTROPHES = str.maketrans({"\u2019": "'", "\u2018": "'", "\u02bc": "'", "`": "'"})
RELATIVE_DAY = re.compile(r"\b(tomorrow|yesterday|today|tonight|kal|aaj|parso)\b", re.I)
CALL_RESTRICTION = re.compile(
    r"\b(can't|cannot|can not|cant|unable to|won't be able to|don't call|dont call|do not call"
    r"|no calls?|not available|busy)\b.*\b(until|till|til|before)\b"
)


def same_day(word, message, run):
    """Whether a relative word ("today") refers to the delivery day, judged by when it was sent."""
    if word.casefold() not in SAME_DAY_WORDS or message.original_sent_at is None:
        return False
    sent = message.original_sent_at
    if sent.tzinfo is None:
        sent = sent.replace(tzinfo=timezone.utc)
    local = sent.astimezone(ZoneInfo(getattr(run, "timezone", None) or "UTC"))
    return local.date().isoformat() == run.service_date


def field_flags(kind, value, quote, message, driver, run, uncertain=False):
    flags = []
    lower = quote.casefold().translate(APOSTROPHES)
    if not quote or quote not in message.text:
        flags.append("unsupported_quote")
    if not value.get("label", "").strip():
        flags.append("needs_clarification")
    if uncertain or kind == "question":
        flags.append("needs_clarification")
    start, end = value.get("start_minute"), value.get("end_minute")
    if start is not None and end is not None and start >= end:
        flags.append("invalid_time")
    if kind == "delivery_window":
        if start is None or end is None:
            flags.append("unbounded_window")
        if (start is not None and (start < driver.shift_start or start >= driver.shift_end)) or (
            end is not None and end > driver.shift_end
        ):
            flags.append("outside_shift")
    if kind in {"call_availability", "delivery_window"}:
        day = value.get("service_date")
        if day:
            try:
                date.fromisoformat(day)
            except ValueError:
                flags.append("invalid_date")
            else:
                if day != run.service_date:
                    flags.append("different_service_date")
        # Only the quoted evidence decides whether this fact depends on a relative day.
        relative = RELATIVE_DAY.search(quote)
        if relative and message.original_sent_at is None:
            flags.append("missing_original_time")
        if relative and not day and not same_day(relative.group(1), message, run):
            # "Tomorrow" or "kal" with no worked-out date must never become today's time,
            # even after the send time is known.
            flags.append("unresolved_date")
    if kind == "call_availability":
        mode = value.get("mode")
        needs_start = mode in {
            "available_after",
            "unavailable_after",
            "available_between",
            "unavailable_between",
        }
        needs_end = mode in {
            "available_before",
            "unavailable_before",
            "available_between",
            "unavailable_between",
        }
        if (needs_start and (start is None or start >= 1440)) or (needs_end and end is None):
            flags.append("invalid_time")
        if CALL_RESTRICTION.search(lower) and value.get("mode") != "unavailable_before":
            flags.append("negation_mismatch")
        if value.get("mode") == "unavailable_before" and end is None:
            flags.append("needs_clarification")
    if kind == "receiver":
        # Check the instruction exactly as the driver will read it, not the separate fields.
        rendered = receiver_line(value).casefold().translate(APOSTROPHES)
        if re.search(r"\b(if|unless)\b|only when", lower) and not CONDITIONAL.search(rendered):
            flags.append("missing_receiver_condition")
        wording = rendered
        if "sign" in wording and "sign" not in lower:
            flags.append("unsupported_signature")
        # Mentioning signing is not permission when the customer explicitly prohibits it.
        no_sign = (
            r"\b(can't|cannot|cant|can not|must not|may not|not allowed to|not permitted to)"
            r"\s+sign\b"
        )
        if re.search(no_sign, lower) and not re.search(no_sign, wording):
            flags.append("unsupported_signature")
    if kind == "contact_preference":
        if not re.search(r"\b(text|message|sms|whatsapp|call)\b", lower):
            flags.append("unsupported_contact_preference")
        if "text" in value.get("label", "").casefold() and not re.search(
            r"\b(text|message|sms|whatsapp)\b", lower
        ):
            flags.append("unsupported_contact_preference")
    return list(dict.fromkeys(flags))


def prepare_facts(session, delivery, message, extraction):
    driver = session.get(Driver, delivery.driver_id)
    run = session.get(Run, delivery.run_id)
    confirmed = session.scalars(
        select(Fact).where(Fact.delivery_id == delivery.id, Fact.state == "confirmed")
    ).all()
    facts = []
    for proposed in extraction.facts:
        value, ambiguous = stored_value(proposed.value, driver)
        flags = field_flags(
            proposed.kind, value, proposed.quote, message, driver, run, proposed.uncertain
        )
        if ambiguous:
            flags.append("ambiguous_time")
        if any(f.kind == proposed.kind and f.value != value for f in confirmed):
            flags.append("conflicts_with_confirmed")
        facts.append(
            Fact(
                delivery_id=delivery.id,
                message_id=message.id,
                kind=proposed.kind,
                value=value,
                quote=proposed.quote,
                flags=flags,
                state="invalid" if "unsupported_quote" in flags else "proposed",
            )
        )
    for question in extraction.open_questions:
        facts.append(
            Fact(
                delivery_id=delivery.id,
                message_id=message.id,
                kind="question",
                value={"label": question},
                quote=message.text,
                flags=["needs_clarification"],
                state="proposed",
            )
        )
    return facts
