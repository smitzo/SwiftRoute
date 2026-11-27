from typing import Literal

from fastapi import APIRouter, HTTPException
from pydantic import AwareDatetime, BaseModel, Field
from sqlalchemy import select

from backend.app.api.auth import DriverAccess
from backend.app.api.dependencies import SessionDep
from backend.app.db.models import CaseEvent, Delivery, Run
from backend.app.services.route import driver_stop_view, reorder

router = APIRouter(prefix="/api/driver")


class DriverOrder(BaseModel):
    action: Literal["up", "down", "time"]
    delivery_id: str | None = None


class Handover(BaseModel):
    note: str = Field(default="", max_length=500)
    # When the driver tapped Delivered; differs from now if the phone was offline.
    delivered_at: AwareDatetime | None = None


def route_view(session, driver):
    run = session.get(Run, driver.run_id)
    deliveries = session.scalars(
        select(Delivery)
        .where(Delivery.driver_id == driver.id)
        .order_by(Delivery.position, Delivery.reference)
    ).all()
    rows = [driver_stop_view(session, d) for d in deliveries]
    return {
        "service_date": run.service_date,
        "timezone": run.timezone,
        "driver": {
            "name": driver.name,
            "city": driver.city,
            "shift_start": driver.shift_start,
            "shift_end": driver.shift_end,
        },
        "stops": [r for r in rows if r["status"] != "delivered"],
        "completed": [r for r in rows if r["status"] == "delivered"],
    }


@router.get("")
def driver_route(driver: DriverAccess, session: SessionDep):
    return route_view(session, driver)


@router.post("/order")
def driver_reorder(payload: DriverOrder, driver: DriverAccess, session: SessionDep):
    reorder(session, driver.run_id, driver.id, payload.action, payload.delivery_id, "driver")
    return route_view(session, driver)


@router.post("/deliveries/{delivery_id}/delivered")
def driver_delivered(
    delivery_id: str, payload: Handover, driver: DriverAccess, session: SessionDep
):
    delivery = session.scalar(
        select(Delivery).where(Delivery.id == delivery_id, Delivery.driver_id == driver.id)
    )
    if delivery is None:
        raise HTTPException(404, "Stop not found on this route.")
    if delivery.status != "delivered":
        delivery.status = "delivered"
        session.add(
            CaseEvent(
                run_id=delivery.run_id,
                delivery_id=delivery.id,
                kind="delivery_completed",
                payload={
                    "evidence": payload.note.strip(),
                    "recorded_by": "driver",
                    "reported_at": payload.delivered_at.isoformat()
                    if payload.delivered_at
                    else None,
                },
            )
        )
        session.commit()
    return route_view(session, driver)
