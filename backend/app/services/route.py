from typing import Literal

from fastapi import HTTPException
from pydantic import BaseModel
from sqlalchemy import select

from backend.app.db.models import CaseEvent, Delivery, Run
from backend.app.services.notes import note_text
from backend.app.services.presenters import is_late


class OrderInput(BaseModel):
    """Move one stop up or down, or sort the route by accepted time."""

    action: Literal["up", "down", "time"]
    delivery_id: str | None = None


def reorder(session, run_id, driver_id, action, delivery_id, actor):
    """Move one unfinished stop up or down, or sort by accepted time. Never silent."""
    deliveries = session.scalars(
        select(Delivery)
        .where(
            Delivery.run_id == run_id,
            Delivery.driver_id == driver_id,
            Delivery.status != "delivered",
        )
        .order_by(Delivery.position, Delivery.reference)
    ).all()
    if action == "time":
        deliveries.sort(
            key=lambda d: (d.accepted_start is None, d.accepted_start or 0, d.reference)
        )
    else:
        index = next((i for i, d in enumerate(deliveries) if d.id == delivery_id), None)
        if index is None:
            raise HTTPException(404, "Unfinished stop not found.")
        target = index + (-1 if action == "up" else 1)
        if not 0 <= target < len(deliveries):
            raise HTTPException(409, "This stop is already at that end of the list.")
        deliveries[index], deliveries[target] = deliveries[target], deliveries[index]
    for position, delivery in enumerate(deliveries):
        delivery.position = position
    session.add(
        CaseEvent(
            run_id=run_id,
            kind="order_changed",
            payload={"action": action, "order": [d.id for d in deliveries], "by": actor},
        )
    )
    session.commit()


def driver_stop_view(session, delivery):
    """What a driver may see: the stop, its accepted window and confirmed instructions."""
    return {
        "id": delivery.id,
        "reference": delivery.reference,
        "customer_name": delivery.customer_name,
        "address": delivery.address,
        "neighborhood": delivery.neighborhood,
        "accepted_start": delivery.accepted_start,
        "accepted_end": delivery.accepted_end,
        "driver_note": note_text(session, delivery.id),
        "status": delivery.status,
        "late": is_late(session.get(Run, delivery.run_id), delivery),
        "position": delivery.position,
    }


def route_progress(session, delivery):
    """Where this delivery sits on its driver's route today, as counts only.

    Customers see their own position and how many stops are done or ahead of them,
    never other customers' details.
    """
    route = session.scalars(
        select(Delivery)
        .where(Delivery.driver_id == delivery.driver_id)
        .order_by(Delivery.position, Delivery.reference)
    ).all()
    open_stops = [d for d in route if d.status != "delivered"]
    done = len(route) - len(open_stops)
    if delivery.status == "delivered":
        return {"total": len(route), "delivered": done, "stop": None, "ahead": 0}
    index = next(i for i, d in enumerate(open_stops) if d.id == delivery.id)
    return {"total": len(route), "delivered": done, "stop": done + index + 1, "ahead": index}
