from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import func, select

from backend.app.api.auth import StaffRun, staff_delivery
from backend.app.api.dependencies import SessionDep
from backend.app.db.models import CaseEvent, Delivery, Driver
from backend.app.services.notes import stage
from backend.app.services.presenters import delivery_view, example_now, iso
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


def run_drivers(session, run_id):
    """Drivers in a stable order: the one with the main demo delivery (lowest reference) first."""
    first_reference = (
        select(func.min(Delivery.reference))
        .where(Delivery.driver_id == Driver.id)
        .scalar_subquery()
    )
    return session.scalars(
        select(Driver).where(Driver.run_id == run_id).order_by(first_reference)
    ).all()


@router.get("/stops")
def stops(run: StaffRun, session: SessionDep):
    drivers = run_drivers(session, run.id)
    driver = drivers[0]
    rank = {d.id: i for i, d in enumerate(drivers)}
    # Each driver's route in that driver's order, the main route first.
    deliveries = sorted(
        session.scalars(select(Delivery).where(Delivery.run_id == run.id)).all(),
        key=lambda d: (rank.get(d.driver_id, len(rank)), d.position, d.reference),
    )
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
        "demo_clock": example_now(run).strftime("%H:%M") if run.clock_offset_minutes else None,
        "service_date": run.service_date,
        "timezone": run.timezone,
        "driver": {
            "name": driver.name,
            "city": driver.city,
            "shift_start": driver.shift_start,
            "shift_end": driver.shift_end,
        },
        # Staff re-share driver links like customer links; customers never receive these.
        "drivers": [
            {
                "id": d.id,
                "name": d.name,
                "city": d.city,
                "shift_start": d.shift_start,
                "shift_end": d.shift_end,
                "token": d.access_token,
            }
            for d in drivers
        ],
        "stops": [d for d in rows if d["status"] != "delivered"],
        "completed": [d for d in rows if d["status"] == "delivered"],
    }


@router.post("/order")
def reorder_stops(payload: OrderInput, run: StaffRun, session: SessionDep):
    target = payload.delivery_id and session.scalar(
        select(Delivery).where(Delivery.id == payload.delivery_id, Delivery.run_id == run.id)
    )
    driver_id = target.driver_id if target else run_drivers(session, run.id)[0].id
    reorder(session, run.id, driver_id, payload.action, payload.delivery_id, "staff")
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
