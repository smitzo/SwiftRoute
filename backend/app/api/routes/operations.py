from typing import Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import select

from backend.app.api.auth import StaffRun, staff_delivery
from backend.app.api.dependencies import SessionDep
from backend.app.db.models import CaseEvent, Delivery, Driver, Fact, Message, WindowRequest
from backend.app.services.presenters import delivery_view, iso

router = APIRouter(prefix="/api/operations")


class OrderInput(BaseModel):
    action: Literal["up", "down", "time"]
    delivery_id: str | None = None


class CompletionInput(BaseModel):
    evidence: str = Field(min_length=8, max_length=500)

    @field_validator("evidence")
    @classmethod
    def require_evidence(cls, value):
        if len(value.strip()) < 8:
            raise ValueError("Describe the explicit driver confirmation.")
        return value


def has_pending(session, delivery_id):
    facts = session.scalars(select(Fact).where(Fact.delivery_id == delivery_id)).all()
    messages = session.scalars(select(Message).where(Message.delivery_id == delivery_id)).all()
    windows = session.scalar(
        select(WindowRequest.id).where(
            WindowRequest.delivery_id == delivery_id, WindowRequest.state == "pending"
        )
    )
    return bool(
        windows
        or any(f.state in {"proposed", "invalid"} for f in facts)
        or any(m.ai_state in {"pending", "processing"} for m in messages)
        or any(
            m.handled_at is None and not any(f.message_id == m.id for f in facts) for m in messages
        )
    )


@router.get("/stops")
def stops(run: StaffRun, session: SessionDep):
    driver = session.scalar(select(Driver).where(Driver.run_id == run.id))
    deliveries = session.scalars(
        select(Delivery)
        .where(Delivery.run_id == run.id)
        .order_by(Delivery.position, Delivery.reference)
    ).all()
    rows = [
        {**delivery_view(session, d), "pending": has_pending(session, d.id)} for d in deliveries
    ]
    return {
        "service_date": run.service_date,
        "timezone": run.timezone,
        "driver": {
            "name": driver.name,
            "city": driver.city,
            "shift_start": driver.shift_start,
            "shift_end": driver.shift_end,
        },
        "stops": [d for d in rows if d["status"] != "delivered"],
        "completed": [d for d in rows if d["status"] == "delivered"],
    }


@router.post("/order")
def reorder(payload: OrderInput, run: StaffRun, session: SessionDep):
    deliveries = session.scalars(
        select(Delivery)
        .where(Delivery.run_id == run.id, Delivery.status != "delivered")
        .order_by(Delivery.position, Delivery.reference)
    ).all()
    if payload.action == "time":
        deliveries.sort(
            key=lambda d: (d.accepted_start is None, d.accepted_start or 0, d.reference)
        )
    else:
        index = next((i for i, d in enumerate(deliveries) if d.id == payload.delivery_id), None)
        if index is None:
            raise HTTPException(404, "Unfinished delivery not found in this example.")
        target = index + (-1 if payload.action == "up" else 1)
        if not 0 <= target < len(deliveries):
            raise HTTPException(409, "This stop is already at that end of the list.")
        deliveries[index], deliveries[target] = deliveries[target], deliveries[index]
    for position, delivery in enumerate(deliveries):
        delivery.position = position
    session.add(
        CaseEvent(
            run_id=run.id,
            kind="order_changed",
            payload={"action": payload.action, "order": [d.id for d in deliveries]},
        )
    )
    session.commit()
    return stops(run, session)


@router.post("/deliveries/{delivery_id}/complete")
def complete(delivery_id: str, payload: CompletionInput, run: StaffRun, session: SessionDep):
    delivery = staff_delivery(delivery_id, run, session)
    if delivery.status != "delivered":
        delivery.status = "delivered"
        session.add(
            CaseEvent(
                run_id=run.id,
                delivery_id=delivery.id,
                kind="delivery_completed",
                payload={"evidence": payload.evidence, "recorded_by": "staff"},
            )
        )
        session.commit()
    return delivery_view(session, delivery)


@router.get("/deliveries/{delivery_id}/history")
def history(delivery_id: str, run: StaffRun, session: SessionDep):
    staff_delivery(delivery_id, run, session)
    events = session.scalars(
        select(CaseEvent)
        .where(
            CaseEvent.run_id == run.id,
            (CaseEvent.delivery_id == delivery_id) | (CaseEvent.delivery_id.is_(None)),
        )
        .order_by(CaseEvent.created_at, CaseEvent.id)
    ).all()
    return [
        {"id": e.id, "kind": e.kind, "payload": e.payload, "created_at": iso(e.created_at)}
        for e in events
    ]
