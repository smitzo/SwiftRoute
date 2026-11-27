import re
from datetime import date

from sqlalchemy import select

from backend.app.db.models import Driver, Fact, Run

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
}


APOSTROPHES = str.maketrans({"\u2019": "'", "\u2018": "'", "\u02bc": "'", "`": "'"})
RELATIVE_DAY = re.compile(r"\b(tomorrow|yesterday|today|tonight|kal|aaj|parso)\b", re.I)
CALL_RESTRICTION = re.compile(
    r"\b(can't|cannot|can not|cant|unable to|won't be able to|don't call|dont call|do not call"
    r"|no calls?|not available|busy)\b.*\b(until|till|til|before)\b"
)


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
        if RELATIVE_DAY.search(quote) and message.original_sent_at is None:
            flags.append("missing_original_time")
    if kind == "call_availability":
        if CALL_RESTRICTION.search(lower) and value.get("mode") != "unavailable_before":
            flags.append("negation_mismatch")
        if value.get("mode") == "unavailable_before" and end is None:
            flags.append("needs_clarification")
    if kind == "receiver":
        if re.search(r"\b(if|unless)\b|only when", lower) and not value.get("condition"):
            flags.append("missing_receiver_condition")
        wording = " ".join(str(value.get(k) or "") for k in ("label", "receiver", "condition"))
        if "sign" in wording.casefold() and "sign" not in lower:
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
        value = proposed.value.model_dump()
        flags = field_flags(
            proposed.kind, value, proposed.quote, message, driver, run, proposed.uncertain
        )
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
