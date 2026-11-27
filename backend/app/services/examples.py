import secrets
from datetime import datetime
from zoneinfo import ZoneInfo

from sqlalchemy.orm import Session

from backend.app.core.tokens import token_hash
from backend.app.db.models import CaseEvent, Delivery, Driver, Run
from backend.app.services.demo_data import example_day, minutes


def create_demo(session: Session, name: str | None = None, role: str | None = None) -> dict:
    """Create a fresh fictional day; a visitor's name becomes the role they picked."""
    day = example_day()
    staff_token = secrets.token_urlsafe(32)
    run = Run(
        staff_token_hash=token_hash(staff_token),
        service_date=datetime.now(ZoneInfo(day["timezone"])).date().isoformat(),
        timezone=day["timezone"],
        staff_name=name if role == "dispatcher" else None,
    )
    session.add(run)
    session.flush()
    driver_token = secrets.token_urlsafe(32)
    driver = Driver(
        run_id=run.id,
        name=name if role == "driver" and name else day["driver"]["name"],
        city=day["driver"]["city"],
        shift_start=minutes(day["driver"]["shift_start"]),
        shift_end=minutes(day["driver"]["shift_end"]),
        access_token=driver_token,
    )
    session.add(driver)
    session.flush()
    links = []
    for position, stop in enumerate(day["stops"]):
        start, end = (minutes(t) for t in stop["window"]) if stop["window"] else (None, None)
        token = secrets.token_urlsafe(32)
        delivery = Delivery(
            run_id=run.id,
            driver_id=driver.id,
            reference=stop["reference"],
            customer_name=(
                name if role == "customer" and name and position == 0 else stop["customer_name"]
            ),
            address=stop["address"],
            neighborhood=stop["neighborhood"],
            customer_token=token,
            planned_start=start,
            planned_end=end,
            accepted_start=start,
            accepted_end=end,
            position=position,
        )
        session.add(delivery)
        session.flush()
        links.append({"delivery_id": delivery.id, "reference": stop["reference"], "token": token})
    session.add(CaseEvent(run_id=run.id, kind="example_created", payload={"synthetic": True}))
    session.commit()
    return {
        "run_id": run.id,
        "staff_token": staff_token,
        "driver_token": driver_token,
        "customer_links": links,
        "name": name,
        "role": role,
    }
