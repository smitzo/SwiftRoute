from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import select

from .access import CustomerDelivery, StaffRun, staff_delivery
from .dependencies import SessionDep
from .models import CaseEvent, Driver, WindowRequest
from .views import delivery_view

router = APIRouter(prefix="/api")


class WindowChoice(BaseModel):
    start_minute: int = Field(ge=0, lt=1440)
    end_minute: int = Field(gt=0, le=1440)

    @model_validator(mode="after")
    def chronological(self):
        if self.end_minute <= self.start_minute:
            raise ValueError("Window must finish after it starts.")
        return self


def within_shift(start, end, driver):
    return (
        start is not None
        and end is not None
        and driver.shift_start <= start < end <= driver.shift_end
    )


@router.post("/operations/deliveries/{delivery_id}/clarification")
def clarify(delivery_id: str, run: StaffRun, session: SessionDep):
    delivery = staff_delivery(delivery_id, run, session)
    if delivery.status == "delivered":
        raise HTTPException(409, "This delivery is already complete.")
    driver = session.get(Driver, delivery.driver_id)
    delivery.offered_windows = [
        {"start_minute": start, "end_minute": end}
        for start, end in [(840, 900), (960, 1020), (1020, 1080)]
        if within_shift(start, end, driver)
    ]
    delivery.clarification = (
        "Which of these delivery windows works for you? "
        "Your choice stays pending until staff confirm it."
    )
    session.add(
        CaseEvent(
            run_id=run.id,
            delivery_id=delivery.id,
            kind="windows_offered",
            payload={"windows": delivery.offered_windows},
        )
    )
    session.commit()
    return delivery_view(session, delivery)


@router.post("/customer/window")
def choose_window(payload: WindowChoice, delivery: CustomerDelivery, session: SessionDep):
    if delivery.status == "delivered":
        raise HTTPException(409, "This delivery is already complete.")
    driver = session.get(Driver, delivery.driver_id)
    if payload.model_dump() not in delivery.offered_windows or not within_shift(
        payload.start_minute, payload.end_minute, driver
    ):
        raise HTTPException(
            422, "Choose an offered in-shift window or ask staff for another arrangement."
        )
    pending = session.scalars(
        select(WindowRequest).where(
            WindowRequest.delivery_id == delivery.id, WindowRequest.state == "pending"
        )
    ).all()
    for old in pending:
        if (old.start_minute, old.end_minute) == (payload.start_minute, payload.end_minute):
            return delivery_view(session, delivery)
        old.state = "declined"
    request = WindowRequest(delivery_id=delivery.id, **payload.model_dump())
    session.add(request)
    session.flush()
    session.add(
        CaseEvent(
            run_id=delivery.run_id,
            delivery_id=delivery.id,
            kind="window_requested",
            payload={"request_id": request.id, **payload.model_dump()},
        )
    )
    session.commit()
    return delivery_view(session, delivery)
