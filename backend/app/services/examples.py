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
    links, drivers = [], []
    for index, plan in enumerate(day["drivers"]):
        # The visitor's name goes to the first driver, whose route holds the main demo delivery.
        named = role == "driver" and name and index == 0
        driver = Driver(
            run_id=run.id,
            name=name if named else plan["name"],
            city=plan["city"],
            shift_start=minutes(plan["shift_start"]),
            shift_end=minutes(plan["shift_end"]),
            access_token=secrets.token_urlsafe(32),
        )
        session.add(driver)
        session.flush()
        drivers.append({"name": driver.name, "city": driver.city, "token": driver.access_token})
        for position, stop in enumerate(plan["stops"]):
            start, end = (minutes(t) for t in stop["window"]) if stop["window"] else (None, None)
            first = index == 0 and position == 0
            token = secrets.token_urlsafe(32)
            delivery = Delivery(
                run_id=run.id,
                driver_id=driver.id,
                reference=stop["reference"],
                customer_name=(
                    name if role == "customer" and name and first else stop["customer_name"]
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
            links.append(
                {"delivery_id": delivery.id, "reference": stop["reference"], "token": token}
            )
    session.add(CaseEvent(run_id=run.id, kind="example_created", payload={"synthetic": True}))
    session.commit()
    return {
        "run_id": run.id,
        "staff_token": staff_token,
        "driver_token": drivers[0]["token"],
        "drivers": drivers,
        "customer_links": links,
        "name": name,
        "role": role,
    }
