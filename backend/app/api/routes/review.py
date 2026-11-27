from typing import Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from backend.app.ai.proposals import BLOCKING_FLAGS, field_flags
from backend.app.ai.schemas import FactKind, FactValue
from backend.app.api.auth import StaffRun, staff_delivery
from backend.app.api.dependencies import SessionDep
from backend.app.db.models import (
    CaseEvent,
    Decision,
    Delivery,
    Driver,
    Fact,
    Message,
    NoteLine,
    Run,
    WindowRequest,
)
from backend.app.services.notes import add_line, drop_lines_for_facts, line_for_fact
from backend.app.services.presenters import delivery_view, fact_view

router = APIRouter(prefix="/api/operations/deliveries")


class ReviewInput(BaseModel):
    action: Literal["confirm", "correct", "reject"]
    value: FactValue | None = None
    reason: str = Field(default="", max_length=500)


class LineInput(BaseModel):
    text: str = Field(min_length=1, max_length=240)


class ManualInput(BaseModel):
    message_id: str
    kind: FactKind
    value: FactValue
    quote: str = Field(min_length=1, max_length=2000)


@router.post("/{delivery_id}/manual-facts", status_code=201)
def manual_fact(delivery_id: str, payload: ManualInput, run: StaffRun, session: SessionDep):
    delivery = staff_delivery(delivery_id, run, session)
    if delivery.status == "delivered":
        raise HTTPException(409, "Completed delivery facts cannot be changed.")
    message = session.scalar(
        select(Message).where(Message.id == payload.message_id, Message.delivery_id == delivery.id)
    )
    if message is None:
        raise HTTPException(404, "Source message not found in this delivery.")
    flags = field_flags(
        payload.kind,
        payload.value.model_dump(),
        payload.quote,
        message,
        session.get(Driver, delivery.driver_id),
        run,
    )
    if "unsupported_quote" in flags:
        raise HTTPException(422, "The exact evidence must occur in the original reply.")
    fact = Fact(
        delivery_id=delivery.id,
        message_id=message.id,
        kind=payload.kind,
        value=payload.value.model_dump(),
        quote=payload.quote,
        flags=flags,
        origin="manual",
        state="proposed",
    )
    session.add(fact)
    session.flush()
    session.add(
        CaseEvent(
            run_id=run.id,
            delivery_id=delivery.id,
            kind="manual_fact_proposed",
            payload={"fact_id": fact.id, "message_id": message.id},
        )
    )
    session.commit()
    return fact_view(fact)


@router.post("/{delivery_id}/facts/{fact_id}")
def review_fact(
    delivery_id: str, fact_id: str, payload: ReviewInput, run: StaffRun, session: SessionDep
):
    delivery = staff_delivery(delivery_id, run, session)
    session.scalar(select(Delivery).where(Delivery.id == delivery.id).with_for_update())
    fact = session.scalar(
        select(Fact).where(Fact.id == fact_id, Fact.delivery_id == delivery.id).with_for_update()
    )
    if fact is None:
        raise HTTPException(404, "Proposed fact not found.")
    if fact.state == "confirmed" and payload.action == "confirm":
        return {"fact": fact_view(fact), "delivery": delivery_view(session, delivery)}
    if fact.state not in {"proposed", "invalid"} or delivery.status == "delivered":
        raise HTTPException(409, "Refresh this case; the fact is no longer awaiting review.")
    previous = dict(fact.value)
    if payload.action == "reject":
        fact.state = "rejected"
    else:
        if fact.kind == "question":
            raise HTTPException(422, "An open question requires clarification, not confirmation.")
        if payload.action == "correct" and (payload.value is None or not payload.reason.strip()):
            raise HTTPException(422, "Corrections need the replacement value and a reason.")
        if payload.action == "confirm" and "ambiguous_time" in fact.flags:
            raise HTTPException(
                422, "This time could mean AM or PM. Correct it with the intended time."
            )
        value = payload.value.model_dump() if payload.action == "correct" else fact.value
        value = FactValue.model_validate(value).model_dump()
        message = session.get(Message, fact.message_id)
        flags = field_flags(
            fact.kind,
            value,
            fact.quote,
            message,
            session.get(Driver, delivery.driver_id),
            session.get(Run, delivery.run_id),
        )
        if BLOCKING_FLAGS.intersection(flags) or not value["label"].strip():
            raise HTTPException(
                422, {"message": "Clarify or correct this fact before confirming.", "flags": flags}
            )
        if fact.kind == "call_availability" and (
            value.get("mode") in {None, "unspecified"}
            or (value.get("start_minute") is None and value.get("end_minute") is None)
        ):
            raise HTTPException(422, "Confirm the call availability direction and time first.")
        # Only the agreed delivery window replaces an earlier one. Other instructions add up:
        # "use the east gate" and "the doorbell is broken" both stay until staff remove one.
        if fact.kind == "delivery_window":
            old = session.scalars(
                select(Fact).where(
                    Fact.delivery_id == delivery.id,
                    Fact.kind == "delivery_window",
                    Fact.state == "confirmed",
                )
            ).all()
            for existing in old:
                existing.state = "superseded"
            drop_lines_for_facts(session, [existing.id for existing in old])
            session.flush()
        fact.value, fact.flags, fact.state = value, flags, "confirmed"
        if fact.kind != "delivery_window":
            add_line(session, delivery.id, line_for_fact(fact), fact)
        if fact.kind == "delivery_window":
            delivery.accepted_start, delivery.accepted_end = (
                value["start_minute"],
                value["end_minute"],
            )
            bounds = (value["start_minute"], value["end_minute"])
            matched = False
            pending = session.scalars(
                select(WindowRequest).where(
                    WindowRequest.delivery_id == delivery.id, WindowRequest.state == "pending"
                )
            ).all()
            # Staff confirmation settles any open customer choice so it cannot override later.
            for request in pending:
                if (request.start_minute, request.end_minute) == bounds:
                    request.state, matched = "accepted", True
                else:
                    request.state = "declined"
            if not matched:
                session.add(
                    WindowRequest(
                        delivery_id=delivery.id,
                        start_minute=bounds[0],
                        end_minute=bounds[1],
                        state="accepted",
                    )
                )
            delivery.clarification, delivery.offered_windows = None, []
    session.add(
        Decision(
            fact_id=fact.id,
            action=payload.action,
            previous_value=previous,
            new_value=fact.value if fact.state == "confirmed" else None,
            reason=payload.reason,
        )
    )
    session.add(
        CaseEvent(
            run_id=run.id,
            delivery_id=delivery.id,
            kind="fact_reviewed",
            payload={"fact_id": fact.id, "action": payload.action, "reason": payload.reason},
        )
    )
    try:
        session.commit()
    except IntegrityError as exc:
        session.rollback()
        raise HTTPException(
            409, "This case changed during review. Refresh before deciding."
        ) from exc
    return {"fact": fact_view(fact), "delivery": delivery_view(session, delivery)}


@router.post("/{delivery_id}/note-lines", status_code=201)
def add_note_line(delivery_id: str, payload: LineInput, run: StaffRun, session: SessionDep):
    """Staff write a line for the driver themselves."""
    delivery = staff_delivery(delivery_id, run, session)
    if delivery.status == "delivered":
        raise HTTPException(409, "Completed deliveries keep their note.")
    text = payload.text.strip()
    if not text:
        raise HTTPException(422, "Write the line for the driver.")
    line = add_line(session, delivery.id, text)
    session.flush()
    session.add(
        CaseEvent(
            run_id=run.id,
            delivery_id=delivery.id,
            kind="note_line_added",
            payload={"line_id": line.id, "text": text},
        )
    )
    session.commit()
    return delivery_view(session, delivery)


@router.post("/{delivery_id}/note-lines/{line_id}/remove")
def remove_note_line(delivery_id: str, line_id: str, run: StaffRun, session: SessionDep):
    """Take a line off the driver's note; a line from a suggestion rejects that suggestion."""
    delivery = staff_delivery(delivery_id, run, session)
    if delivery.status == "delivered":
        raise HTTPException(409, "Completed deliveries keep their note.")
    line = session.scalar(
        select(NoteLine).where(NoteLine.id == line_id, NoteLine.delivery_id == delivery.id)
    )
    if line is None:
        raise HTTPException(404, "Line not found on this delivery.")
    fact = session.get(Fact, line.fact_id) if line.fact_id else None
    if fact is not None and fact.state == "confirmed":
        fact.state = "rejected"
        session.add(
            Decision(
                fact_id=fact.id,
                action="reject",
                previous_value=dict(fact.value),
                new_value=None,
                reason="Removed from the driver's note",
            )
        )
    session.add(
        CaseEvent(
            run_id=run.id,
            delivery_id=delivery.id,
            kind="note_line_removed",
            payload={"line_id": line.id, "text": line.text},
        )
    )
    session.delete(line)
    session.commit()
    return delivery_view(session, delivery)
