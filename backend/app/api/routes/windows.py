from typing import Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import select, update

from backend.app.api.auth import CustomerDelivery, StaffRun, staff_delivery
from backend.app.api.dependencies import SessionDep
from backend.app.db.models import CaseEvent, Driver, Fact, WindowRequest
from backend.app.services.attention import suggested_windows
from backend.app.services.presenters import customer_view, delivery_view

router = APIRouter(prefix="/api")


class WindowChoice(BaseModel):
    start_minute: int = Field(ge=0, lt=1440)
    end_minute: int = Field(gt=0, le=1440)

    @model_validator(mode="after")
    def chronological(self):
        if self.end_minute <= self.start_minute:
            raise ValueError("Window must finish after it starts.")
        return self


class WindowDecision(BaseModel):
    action: Literal["accept", "decline", "follow_up"]
    reason: str = Field(default="", max_length=400)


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
    # Slots that suit the time the customer asked for, when the reply gave one; otherwise
    # (or when none fits the shift) the standard afternoon slots.
    asked = session.scalars(
        select(Fact)
        .where(
            Fact.delivery_id == delivery.id,
            Fact.kind == "delivery_window",
            Fact.state.in_(["proposed", "invalid"]),
        )
        .order_by(Fact.created_at.desc())
    ).first()
    fitting = suggested_windows(driver, asked.value) if asked else []
    offered = [
        {"start_minute": start, "end_minute": end}
        for start, end in fitting or [(840, 900), (960, 1020), (1020, 1080)]
        if within_shift(start, end, driver)
    ]
    if not offered:
        raise HTTPException(
            409,
            "No standard window fits this driver's shift. Follow up with the customer directly.",
        )
    delivery.offered_windows = offered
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
            return customer_view(session, delivery)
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
    return customer_view(session, delivery)


@router.post("/operations/deliveries/{delivery_id}/windows/{request_id}")
def decide_window(
    delivery_id: str, request_id: str, payload: WindowDecision, run: StaffRun, session: SessionDep
):
    delivery = staff_delivery(delivery_id, run, session)
    request = session.scalar(
        select(WindowRequest)
        .where(WindowRequest.id == request_id, WindowRequest.delivery_id == delivery.id)
        .with_for_update()
    )
    if request is None:
        raise HTTPException(404, "Window request not found.")
    if request.state != "pending" or delivery.status == "delivered":
        raise HTTPException(409, "This request can no longer be decided.")
    if payload.action == "accept":
        driver = session.get(Driver, delivery.driver_id)
        if not within_shift(request.start_minute, request.end_minute, driver):
            raise HTTPException(422, "The requested window is outside this driver shift.")
        delivery.accepted_start = request.start_minute
        delivery.accepted_end = request.end_minute
        session.execute(
            update(Fact)
            .where(
                Fact.delivery_id == delivery.id,
                Fact.kind == "delivery_window",
                Fact.state == "confirmed",
            )
            .values(state="superseded")
        )
        # The agreed window answers the customer's time request; settle open proposals.
        session.execute(
            update(Fact)
            .where(
                Fact.delivery_id == delivery.id,
                Fact.kind == "delivery_window",
                Fact.state.in_(("proposed", "invalid")),
            )
            .values(state="superseded")
        )
        delivery.offered_windows = []
        delivery.clarification = None
        request.state = "accepted"
    else:
        request.state = "declined" if payload.action == "decline" else "follow_up"
        # Any decision ends the current offer; staff arrange the time another way.
        delivery.offered_windows = []
        delivery.clarification = None
    session.add(
        CaseEvent(
            run_id=run.id,
            delivery_id=delivery.id,
            kind="window_decided",
            payload={"request_id": request.id, "action": payload.action, "reason": payload.reason},
        )
    )
    session.commit()
    return delivery_view(session, delivery)
