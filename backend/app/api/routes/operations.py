from typing import Annotated

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field, field_validator, model_validator
from sqlalchemy import func, select

from backend.app.api.auth import StaffRun, staff_delivery
from backend.app.api.dependencies import SessionDep
from backend.app.db.models import CaseEvent, Delivery, Driver
from backend.app.services.accounts import add_delivery, clean_name, normalise_email
from backend.app.services.attention import attention
from backend.app.services.demo_data import minutes
from backend.app.services.notes import DeliveryRecords, stage
from backend.app.services.presenters import delivery_view, example_now, iso
from backend.app.services.route import OrderInput, reorder

router = APIRouter(prefix="/api/operations")


class CompletionInput(BaseModel):
    evidence: str = Field(min_length=8, max_length=500)

    @field_validator("evidence")
    @classmethod
    def require_evidence(cls, value):
        if len(value.strip()) < 8:
            raise ValueError("Describe the explicit driver confirmation.")
        return value


def clock_minute(value):
    """HH:MM to minutes after midnight; empty means not set."""
    if value in (None, ""):
        return None
    try:
        hours, mins = value.split(":")
        minute = minutes(value)
    except ValueError as exc:
        raise ValueError("Use a time such as 14:30.") from exc
    if not (len(hours) == 2 and len(mins) == 2 and 0 <= minute <= 1440 and int(mins) < 60):
        raise ValueError("Use a time such as 14:30.")
    return minute


# Minutes of the day; a client sending raw numbers gets the same bounds as "HH:MM".
Minute = Annotated[int, Field(ge=0, le=1440)]


class NewDelivery(BaseModel):
    """A delivery a signed-in dispatcher adds; people are named by email."""

    customer_email: str = Field(max_length=320)
    customer_name: str | None = Field(default=None, max_length=80)
    address: str = Field(min_length=3, max_length=240)
    area: str = Field(min_length=2, max_length=80)
    driver_email: str = Field(max_length=320)
    driver_name: str | None = Field(default=None, max_length=80)
    city: str = Field(default="Pune", min_length=2, max_length=80)
    window_start: Minute | None = None
    window_end: Minute | None = None
    shift_start: Minute = 9 * 60
    shift_end: Minute = 18 * 60

    @field_validator("customer_email", "driver_email")
    @classmethod
    def email_key(cls, value):
        return normalise_email(value)

    @field_validator("customer_name", "driver_name", "address", "area", "city")
    @classmethod
    def tidy(cls, value):
        return clean_name(value)

    @field_validator("window_start", "window_end", "shift_start", "shift_end", mode="before")
    @classmethod
    def minute(cls, value):
        return clock_minute(value) if isinstance(value, str) or value is None else value

    @model_validator(mode="after")
    def times(self):
        if not self.address or not self.area or not self.city:
            raise ValueError("Enter the address, area and city.")
        if (self.window_start is None) != (self.window_end is None):
            raise ValueError("Give both ends of the delivery time, or leave both empty.")
        if self.window_start is not None and self.window_end <= self.window_start:
            raise ValueError("The delivery time must end after it starts.")
        if self.shift_end <= self.shift_start:
            raise ValueError("The driver's shift must end after it starts.")
        return self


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
    # A new account office starts with no drivers until its first delivery.
    driver = drivers[0] if drivers else None
    rank = {d.id: i for i, d in enumerate(drivers)}
    # Each driver's route in that driver's order, the main route first.
    deliveries = sorted(
        session.scalars(select(Delivery).where(Delivery.run_id == run.id)).all(),
        key=lambda d: (rank.get(d.driver_id, len(rank)), d.position, d.reference),
    )
    # One load per kind of record for the whole day, not one per delivery: on a remote
    # database each query costs a network round trip.
    records = DeliveryRecords(session, [d.id for d in deliveries])
    rows = []
    for d in deliveries:
        current = stage(session, d, records)
        rows.append(
            {
                **delivery_view(session, d, records),
                "stage": current,
                "pending": current == "to_approve",
            }
        )
    return {
        "driver_token": driver.access_token if driver else None,
        "staff_name": run.staff_name,
        "owner_email": run.owner_email,
        "demo_clock": example_now(run).strftime("%H:%M") if run.clock_offset_minutes else None,
        "service_date": run.service_date,
        "timezone": run.timezone,
        "driver": driver
        and {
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
                "email": d.email,
            }
            for d in drivers
        ],
        "stops": [d for d in rows if d["status"] != "delivered"],
        "completed": [d for d in rows if d["status"] == "delivered"],
    }


@router.get("/attention")
def needs_you(run: StaffRun, session: SessionDep):
    """The deliveries that need the dispatcher, each with the reason and one action."""
    rank = {d.id: i for i, d in enumerate(run_drivers(session, run.id))}
    deliveries = sorted(
        session.scalars(select(Delivery).where(Delivery.run_id == run.id)).all(),
        key=lambda d: (rank.get(d.driver_id, len(rank)), d.position, d.reference),
    )
    return attention(session, deliveries, DeliveryRecords(session, [d.id for d in deliveries]))


@router.post("/order")
def reorder_stops(payload: OrderInput, run: StaffRun, session: SessionDep):
    target = payload.delivery_id and session.scalar(
        select(Delivery).where(Delivery.id == payload.delivery_id, Delivery.run_id == run.id)
    )
    drivers = run_drivers(session, run.id)
    if not target and not drivers:
        raise HTTPException(409, "There is no route to reorder yet.")
    driver_id = target.driver_id if target else drivers[0].id
    reorder(session, run.id, driver_id, payload.action, payload.delivery_id, "staff")
    return stops(run, session)


@router.post("/deliveries", status_code=201)
def create_delivery(payload: NewDelivery, run: StaffRun, session: SessionDep):
    delivery = add_delivery(session, run, payload.model_dump())
    return delivery_view(session, delivery)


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
