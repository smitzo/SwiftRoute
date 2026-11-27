from fastapi import HTTPException
from sqlalchemy import select

from backend.app.db.models import CaseEvent, Delivery, Fact
from backend.app.services.driver_notes import driver_note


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
    confirmed = session.scalars(
        select(Fact).where(Fact.delivery_id == delivery.id, Fact.state == "confirmed")
    ).all()
    return {
        "id": delivery.id,
        "reference": delivery.reference,
        "customer_name": delivery.customer_name,
        "address": delivery.address,
        "neighborhood": delivery.neighborhood,
        "accepted_start": delivery.accepted_start,
        "accepted_end": delivery.accepted_end,
        "driver_note": driver_note(confirmed),
        "status": delivery.status,
        "position": delivery.position,
    }
