from fastapi import APIRouter
from sqlalchemy import select

from .access import StaffRun
from .dependencies import SessionDep
from .models import Delivery, Driver, Fact, Message, WindowRequest
from .views import delivery_view

router = APIRouter(prefix="/api/operations")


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
        or any(not any(f.message_id == m.id for f in facts) for m in messages)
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
