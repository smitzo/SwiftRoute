from datetime import timedelta
from typing import Annotated, Literal

from fastapi import APIRouter, BackgroundTasks, HTTPException, Request, Response
from pydantic import AwareDatetime, BaseModel, Field, field_validator
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError

from backend.app.ai.pipeline import interpret_message, is_retryable
from backend.app.ai.proposals import field_flags
from backend.app.api.auth import CustomerDelivery, StaffRun, staff_delivery
from backend.app.api.dependencies import SessionDep
from backend.app.db.models import CaseEvent, Delivery, Driver, Fact, Message, Run, utcnow
from backend.app.services.demo_data import sample_replies
from backend.app.services.presenters import (
    customer_message_view,
    delivery_view,
    fact_view,
    iso,
)

router = APIRouter(prefix="/api")


class ReplyInput(BaseModel):
    submission_id: Annotated[str, Field(min_length=8, max_length=64, pattern=r"^[a-zA-Z0-9_-]+$")]
    # Storage limit; replies longer than the interpretation limit are kept for manual review.
    text: Annotated[str, Field(min_length=1, max_length=10000)]

    @field_validator("text")
    @classmethod
    def nonblank(cls, value):
        if not value.strip():
            raise ValueError("Please write a reply.")
        return value


class OriginalTime(BaseModel):
    original_sent_at: AwareDatetime


class PastedReply(ReplyInput):
    source: Literal["sms", "whatsapp", "staff"] = "whatsapp"
    original_sent_at: AwareDatetime | None = None


def message_view(message):
    return {
        "id": message.id,
        "text": message.text,
        "source": message.source,
        "received_at": iso(message.received_at),
        "original_sent_at": iso(message.original_sent_at),
        "ai_state": message.ai_state,
        "ai_detail": message.ai_detail,
    }


def staff_message_view(message, settings):
    return {
        **message_view(message),
        "handled_at": iso(message.handled_at),
        "retryable": is_retryable(message, settings),
    }


def staff_message(session, delivery, message_id):
    message = session.scalar(
        select(Message).where(Message.id == message_id, Message.delivery_id == delivery.id)
    )
    if message is None:
        raise HTTPException(404, "Message not found in this delivery.")
    if delivery.status == "delivered":
        raise HTTPException(409, "This delivery is complete; its messages cannot change.")
    return message


def save_reply(session, delivery, payload, source="customer", original_sent_at=None):
    def existing():
        return session.scalar(
            select(Message).where(
                Message.delivery_id == delivery.id, Message.submission_id == payload.submission_id
            )
        )

    message = existing()
    if message is None:
        if delivery.status == "delivered":
            raise HTTPException(409, "This delivery is complete; the reply cannot change it.")
        now = utcnow()
        message = Message(
            delivery_id=delivery.id,
            submission_id=payload.submission_id,
            text=payload.text,
            source=source,
            received_at=now,
            original_sent_at=now if source == "customer" else original_sent_at,
        )
        session.add(message)
        try:
            session.flush()
        except IntegrityError:
            session.rollback()
            message = existing()
            if message is None:
                raise
        else:
            session.add(
                CaseEvent(
                    run_id=delivery.run_id,
                    delivery_id=delivery.id,
                    kind="reply_received",
                    payload={"message_id": message.id, "source": source},
                )
            )
            session.commit()
            return message, False
    if message.text != payload.text or message.source != source:
        raise HTTPException(409, "Submission ID already belongs to a different reply.")
    return message, True


@router.post("/customer/messages")
def customer_reply(
    payload: ReplyInput,
    delivery: CustomerDelivery,
    session: SessionDep,
    response: Response,
    request: Request,
    background: BackgroundTasks,
):
    message, duplicate = save_reply(session, delivery, payload)
    if not duplicate:
        # Acknowledge first; interpretation runs after the response is sent.
        background.add_task(interpret_message, request.app, message.id)
    response.status_code = 200 if duplicate else 201
    return {**customer_message_view(message), "duplicate": duplicate}


@router.get("/customer/messages")
def customer_messages(delivery: CustomerDelivery, session: SessionDep):
    messages = session.scalars(
        select(Message).where(Message.delivery_id == delivery.id).order_by(Message.received_at)
    ).all()
    return [customer_message_view(message) for message in messages]


@router.post("/operations/deliveries/{delivery_id}/messages")
def paste_reply(
    delivery_id: str,
    payload: PastedReply,
    run: StaffRun,
    session: SessionDep,
    response: Response,
    request: Request,
    background: BackgroundTasks,
):
    delivery = staff_delivery(delivery_id, run, session)
    message, duplicate = save_reply(
        session, delivery, payload, payload.source, payload.original_sent_at
    )
    if not duplicate:
        # Acknowledge first; interpretation runs after the response is sent.
        background.add_task(interpret_message, request.app, message.id)
    response.status_code = 200 if duplicate else 201
    return {**message_view(message), "duplicate": duplicate}


@router.post("/operations/deliveries/{delivery_id}/messages/{message_id}/handled")
def mark_handled(
    delivery_id: str, message_id: str, run: StaffRun, session: SessionDep, request: Request
):
    delivery = staff_delivery(delivery_id, run, session)
    message = staff_message(session, delivery, message_id)
    if message.ai_state in {"pending", "processing"}:
        raise HTTPException(409, "Wait for interpretation to finish, or retry it first.")
    if message.handled_at is None:
        message.handled_at = utcnow()
        session.add(
            CaseEvent(
                run_id=run.id,
                delivery_id=delivery.id,
                kind="message_handled",
                payload={"message_id": message.id},
            )
        )
        session.commit()
    return staff_message_view(message, request.app.state.settings)


@router.post("/operations/deliveries/{delivery_id}/messages/{message_id}/original-time")
def set_original_time(
    delivery_id: str,
    message_id: str,
    payload: OriginalTime,
    run: StaffRun,
    session: SessionDep,
    request: Request,
):
    delivery = staff_delivery(delivery_id, run, session)
    message = staff_message(session, delivery, message_id)
    if message.source == "customer" or message.original_sent_at is not None:
        raise HTTPException(409, "This message already has its original time.")
    message.original_sent_at = payload.original_sent_at
    driver, case_run = session.get(Driver, delivery.driver_id), session.get(Run, delivery.run_id)
    kept = {"conflicts_with_confirmed", "needs_clarification"}
    for fact in session.scalars(
        select(Fact).where(Fact.message_id == message.id, Fact.state == "proposed")
    ):
        fresh = field_flags(fact.kind, fact.value, fact.quote, message, driver, case_run)
        fact.flags = list(dict.fromkeys(fresh + [f for f in fact.flags if f in kept]))
    session.add(
        CaseEvent(
            run_id=run.id,
            delivery_id=delivery.id,
            kind="original_time_recorded",
            payload={"message_id": message.id, "original_sent_at": iso(message.original_sent_at)},
        )
    )
    session.commit()
    return staff_message_view(message, request.app.state.settings)


@router.post("/operations/deliveries/{delivery_id}/messages/{message_id}/retry")
def retry_interpretation(
    delivery_id: str,
    message_id: str,
    run: StaffRun,
    session: SessionDep,
    request: Request,
    background: BackgroundTasks,
):
    settings = request.app.state.settings
    delivery = staff_delivery(delivery_id, run, session)
    message = staff_message(session, delivery, message_id)
    if not is_retryable(message, settings):
        raise HTTPException(409, "Only manual or stalled messages can be interpreted again.")
    previous = message.ai_state
    claimed = message.ai_claimed_at
    updated = session.execute(
        update(Message)
        .where(
            Message.id == message.id, Message.ai_state == previous, Message.ai_claimed_at == claimed
        )
        .values(ai_state="pending", ai_detail=None, ai_claimed_at=None)
    )
    if updated.rowcount != 1:
        raise HTTPException(409, "This reply changed. Refresh before retrying.")
    session.add(
        CaseEvent(
            run_id=run.id,
            delivery_id=delivery.id,
            kind="interpretation_retry_requested",
            payload={"message_id": message.id, "previous_state": previous},
        )
    )
    session.commit()
    background.add_task(interpret_message, request.app, message.id)
    return staff_message_view(message, settings)


@router.get("/operations/deliveries/{delivery_id}/case")
def read_case(delivery_id: str, run: StaffRun, session: SessionDep, request: Request):
    delivery = staff_delivery(delivery_id, run, session)
    messages = session.scalars(
        select(Message).where(Message.delivery_id == delivery.id).order_by(Message.received_at)
    ).all()
    facts = session.scalars(
        select(Fact).where(Fact.delivery_id == delivery.id).order_by(Fact.created_at)
    ).all()
    return {
        "delivery": delivery_view(session, delivery),
        "messages": [staff_message_view(m, request.app.state.settings) for m in messages],
        "facts": [fact_view(f) for f in facts],
        "customer_token": delivery.customer_token,
    }


@router.post("/operations/demo-replies")
def load_demo_replies(
    run: StaffRun, session: SessionDep, request: Request, background: BackgroundTasks
):
    """Load the fictional sample replies into this example through the normal intake.

    Submission IDs are derived from the run, so loading twice returns the same replies.
    """
    if run.owner_email:
        raise HTTPException(409, "Sample replies belong to the one-click demo example.")
    deliveries = {
        d.reference: d
        for d in session.scalars(select(Delivery).where(Delivery.run_id == run.id)).all()
    }
    loaded, existing, skipped = 0, 0, 0
    for index, sample in enumerate(sample_replies()):
        delivery = deliveries.get(sample["reference"])
        if delivery is None or delivery.status == "delivered":
            skipped += 1
            continue
        sent = sample.get("sent_minutes_ago")
        payload = ReplyInput(submission_id=f"demo-{run.id[:12]}-{index}", text=sample["text"])
        message, duplicate = save_reply(
            session,
            delivery,
            payload,
            sample["source"],
            None if sent is None else utcnow() - timedelta(minutes=sent),
        )
        if duplicate:
            existing += 1
        else:
            loaded += 1
            background.add_task(interpret_message, request.app, message.id)
    return {"loaded": loaded, "already_loaded": existing, "skipped": skipped}
