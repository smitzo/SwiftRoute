import secrets
from datetime import datetime
from zoneinfo import ZoneInfo

from sqlalchemy.orm import Session

from backend.app.core.tokens import token_hash
from backend.app.db.models import CaseEvent, Delivery, Driver, Run


def create_demo(session: Session) -> dict:
    staff_token = secrets.token_urlsafe(32)
    run = Run(
        staff_token_hash=token_hash(staff_token),
        service_date=datetime.now(ZoneInfo("Asia/Kolkata")).date().isoformat(),
    )
    session.add(run)
    session.flush()
    driver_token = secrets.token_urlsafe(32)
    driver = Driver(
        run_id=run.id,
        name="Ravi Patil",
        city="Pune",
        shift_start=540,
        shift_end=1080,
        access_token=driver_token,
    )
    session.add(driver)
    session.flush()
    rows = [
        ("SR-142", "Anaya Shah", "Sunrise Apartments, Tower B", "Baner", 600, 660),
        ("SR-143", "Dev Mehta", "12 Maple Lane", "Aundh", 660, 720),
        ("SR-144", "Sara Rao", "Cedar Offices, reception", "Baner", 780, 840),
        ("SR-145", "Ishaan Das", "18 Garden Court", "Pashan", 840, 900),
        ("SR-146", "Mira Sen", "Lakeview Residences, C-4", "Aundh", 900, 960),
        ("SR-147", "Kabir Roy", "Pine Studio, second floor", "Baner", 960, 1020),
        ("SR-148", "Nina Jain", "Meadow House, unit 8", "Pashan", 1020, 1080),
        ("SR-149", "Aarav Paul", "Westfield Annex", "Baner", None, None),
    ]
    links = []
    for position, (reference, name, address, neighborhood, start, end) in enumerate(rows):
        token = secrets.token_urlsafe(32)
        delivery = Delivery(
            run_id=run.id,
            driver_id=driver.id,
            reference=reference,
            customer_name=name,
            address=address,
            neighborhood=neighborhood,
            customer_token=token,
            planned_start=start,
            planned_end=end,
            accepted_start=start,
            accepted_end=end,
            position=position,
        )
        session.add(delivery)
        session.flush()
        links.append({"delivery_id": delivery.id, "reference": reference, "token": token})
    session.add(CaseEvent(run_id=run.id, kind="example_created", payload={"synthetic": True}))
    session.commit()
    return {
        "run_id": run.id,
        "staff_token": staff_token,
        "driver_token": driver_token,
        "customer_links": links,
    }
