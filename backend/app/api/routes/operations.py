from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import select

from backend.app.api.auth import StaffRun, staff_delivery
from backend.app.api.dependencies import SessionDep
from backend.app.db.models import CaseEvent, Delivery, Driver
from backend.app.services.notes import stage
from backend.app.services.presenters import delivery_view, iso
from backend.app.services.route import reorder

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


@router.get("/stops")
def stops(run: StaffRun, session: SessionDep):
    driver = session.scalar(select(Driver).where(Driver.run_id == run.id))
    deliveries = session.scalars(
        select(Delivery)
        .where(Delivery.run_id == run.id)
        .order_by(Delivery.position, Delivery.reference)
    ).all()
    rows = []
    for d in deliveries:
        current = stage(session, d)
        rows.append(
            {
                **delivery_view(session, d),
                "stage": current,
                "pending": current == "to_approve",
            }
        )
    return {
        "driver_token": driver.access_token,
        "staff_name": run.staff_name,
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
def reorder_stops(payload: OrderInput, run: StaffRun, session: SessionDep):
    driver = session.scalar(select(Driver).where(Driver.run_id == run.id))
    reorder(session, run.id, driver.id, payload.action, payload.delivery_id, "staff")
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
