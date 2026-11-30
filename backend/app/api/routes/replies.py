import logging

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy import select

from backend.app.ai.client import InferenceUnavailable
from backend.app.ai.replies import draft_reply, reply_context, reserve_call
from backend.app.api.auth import CustomerDelivery, StaffRun, staff_delivery
from backend.app.api.dependencies import SessionDep
from backend.app.db.models import CaseEvent, Message, TeamReply
from backend.app.services.presenters import delivery_view, iso
from backend.app.services.route import route_progress

router = APIRouter(prefix="/api")
log = logging.getLogger("swiftroute.ai")


class SendReply(BaseModel):
    text: str = Field(min_length=1, max_length=600)
    message_id: str | None = None
    origin: str = Field(default="staff", pattern="^(staff|ai_draft|ai_edited)$")
    # True for a holding answer: the message stays open until someone acts on it.
    follow_up: bool = False


def reply_view(reply):
    return {
        "id": reply.id,
        "message_id": reply.message_id,
        "text": reply.text,
        "origin": reply.origin,
        "follow_up": reply.follow_up,
        "sent_at": iso(reply.sent_at),
    }


def replies_for(session, delivery_id):
    return session.scalars(
        select(TeamReply).where(TeamReply.delivery_id == delivery_id).order_by(TeamReply.sent_at)
    ).all()


@router.post("/operations/deliveries/{delivery_id}/messages/{message_id}/draft-reply")
def draft(delivery_id: str, message_id: str, run: StaffRun, session: SessionDep, request: Request):
    """Ask the model for a reply draft. Nothing is sent; staff edit and send it themselves."""
    settings = request.app.state.settings
    delivery = staff_delivery(delivery_id, run, session)
    message = session.scalar(
        select(Message).where(Message.id == message_id, Message.delivery_id == delivery.id)
    )
    if message is None:
        raise HTTPException(404, "Message not found in this delivery.")
    if not settings.ai_configured:
        raise HTTPException(409, "Automatic drafting is off. Write the reply yourself.")
    context = reply_context(
        delivery_view(session, delivery), route_progress(session, delivery), message.text
    )
    if not reserve_call(session, settings, delivery):
        raise HTTPException(429, "The drafting limit is reached. Write the reply yourself.")
    try:
        result, usage = draft_reply(request.app.state.interpreter, context)
    except Exception as exc:
        # Provider failures carry a category only; anything else is unexpected but must
        # still leave staff with a clear way on, not a server error.
        if not isinstance(exc, InferenceUnavailable):
            log.exception("drafting failed unexpectedly message=%s", message.id)
        raise HTTPException(
            503, "Drafting is unavailable right now. Write the reply yourself."
        ) from exc
    session.add(
        CaseEvent(
            run_id=run.id,
            delivery_id=delivery.id,
            kind="reply_drafted",
            payload={"message_id": message.id, "needs_staff": result.needs_staff, **usage},
        )
    )
    session.commit()
    return {"reply": result.reply, "needs_staff": result.needs_staff, "reason": result.reason}


@router.post("/operations/deliveries/{delivery_id}/replies", status_code=201)
def send(delivery_id: str, payload: SendReply, run: StaffRun, session: SessionDep):
    """Staff send a reply to the customer's page: their own words or an approved draft."""
    delivery = staff_delivery(delivery_id, run, session)
    text = payload.text.strip()
    if not text:
        raise HTTPException(422, "Write the reply first.")
    if payload.message_id is not None and not session.scalar(
        select(Message.id).where(
            Message.id == payload.message_id, Message.delivery_id == delivery.id
        )
    ):
        raise HTTPException(404, "Message not found in this delivery.")
    reply = TeamReply(
        delivery_id=delivery.id,
        message_id=payload.message_id,
        text=text,
        origin=payload.origin,
        follow_up=payload.follow_up,
    )
    session.add(reply)
    session.flush()
    session.add(
        CaseEvent(
            run_id=run.id,
            delivery_id=delivery.id,
            kind="reply_sent",
            payload={
                "reply_id": reply.id,
                "origin": payload.origin,
                "text": text,
                "follow_up": payload.follow_up,
            },
        )
    )
    session.commit()
    return reply_view(reply)


@router.get("/operations/deliveries/{delivery_id}/replies")
def staff_replies(delivery_id: str, run: StaffRun, session: SessionDep):
    delivery = staff_delivery(delivery_id, run, session)
    return [reply_view(r) for r in replies_for(session, delivery.id)]


@router.get("/customer/replies")
def customer_replies(delivery: CustomerDelivery, session: SessionDep):
    # Customers see the words and the time; how the reply was written is internal.
    return [
        {"id": r.id, "text": r.text, "sent_at": iso(r.sent_at)}
        for r in replies_for(session, delivery.id)
    ]
