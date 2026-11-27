import secrets
from datetime import datetime
from zoneinfo import ZoneInfo

from sqlalchemy.orm import Session

from backend.app.core.tokens import token_hash
from backend.app.db.models import CaseEvent, Delivery, Driver, Run
from backend.app.services.demo_data import example_day, minutes, sample_replies

EARLIER = "Delivered earlier today (example data)"


def arrange_for_now(plan, now_minute, focus):
    """Make a fictional route look like a day in progress at the visitor's local time.

    Stops whose window has passed are delivered, except the last one, which is left running
    late on purpose. Focus stops (the main demo delivery and stops with sample replies) move to
    the next free hourly slots inside the shift so they are still ahead of the driver.
    Returns {reference: (start, end, delivered)}.
    """
    shift_end = minutes(plan["shift_end"])
    first_slot = max(minutes(plan["shift_start"]), (now_minute // 60 + 1) * 60)
    slots = list(range(first_slot, shift_end - 59, 60))
    past = [s for s in plan["stops"] if s["window"] and minutes(s["window"][1]) <= now_minute]
    late = next((s for s in reversed(past) if s["reference"] not in focus), None)
    result, moved = {}, 0
    for stop in plan["stops"]:
        start, end = (minutes(t) for t in stop["window"]) if stop["window"] else (None, None)
        delivered = False
        if stop in past:
            if stop["reference"] in focus:
                # Share the remaining hourly slots; with none left the stop stays late.
                if slots:
                    start = slots[moved % len(slots)]
                    end, moved = start + 60, moved + 1
            elif stop is not late:
                delivered = True
        result[stop["reference"]] = (start, end, delivered)
    return result


def create_demo(
    session: Session,
    name: str | None = None,
    role: str | None = None,
    now: datetime | None = None,
    clock_offset: int = 0,
) -> dict:
    """Create a fresh fictional day; a visitor's name becomes the role they picked."""
    day = example_day()
    staff_token = secrets.token_urlsafe(32)
    run = Run(
        staff_token_hash=token_hash(staff_token),
        service_date=datetime.now(ZoneInfo(day["timezone"])).date().isoformat(),
        timezone=day["timezone"],
        staff_name=name if role == "dispatcher" else None,
        clock_offset_minutes=clock_offset or None,
    )
    session.add(run)
    session.flush()
    links, drivers = [], []
    main = day["drivers"][0]["stops"][0]["reference"]
    focus = {main} | {sample["reference"] for sample in sample_replies()}
    for index, plan in enumerate(day["drivers"]):
        arranged = arrange_for_now(plan, now.hour * 60 + now.minute, focus) if now else {}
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
        timed = []
        for stop in plan["stops"]:
            start, end = (minutes(t) for t in stop["window"]) if stop["window"] else (None, None)
            timed.append((stop, *arranged.get(stop["reference"], (start, end, False))))
        if arranged:
            # Keep each route in time order after moving windows; stable for equal times.
            timed.sort(key=lambda t: (t[1] is None, t[1] or 0))
        for position, (stop, start, end, delivered) in enumerate(timed):
            first = stop["reference"] == main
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
                status="delivered" if delivered else "out_for_delivery",
            )
            session.add(delivery)
            session.flush()
            if delivered:
                session.add(
                    CaseEvent(
                        run_id=run.id,
                        delivery_id=delivery.id,
                        kind="delivery_completed",
                        payload={"evidence": EARLIER, "recorded_by": "example"},
                    )
                )
            links.append(
                {"delivery_id": delivery.id, "reference": stop["reference"], "token": token}
            )
    # The main demo delivery's link comes first, whatever its place on the route.
    links.sort(key=lambda link: link["reference"] != main)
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
