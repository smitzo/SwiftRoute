from datetime import datetime, time, timezone
from zoneinfo import ZoneInfo

from fastapi import APIRouter, HTTPException, Request
from sqlalchemy import func, select

from backend.app.api.dependencies import SessionDep
from backend.app.db.models import Run
from backend.app.services.demo_data import example_day
from backend.app.services.examples import create_demo

router = APIRouter(prefix="/api")
# The day runs on the real clock only in the morning. From 15:00 the headline stop (booked
# 14:00-15:00, customer home only after 16:00) would already be past and get moved into a slot
# that suits the customer, so the demo's "would fail" story disappears. Later visits use a
# demo clock from 11:30 instead.
LIVE_START, LIVE_END = 9 * 60, 13 * 60
DEMO_CLOCK = (11, 30)


@router.post("/examples", status_code=201)
def start_example(session: SessionDep, request: Request):
    # Example creation needs no account, so a daily cap protects the shared demo database.
    today = datetime.combine(datetime.now(timezone.utc).date(), time.min, tzinfo=timezone.utc)
    created = session.scalar(
        select(func.count(Run.id)).where(Run.created_at >= today, Run.owner_email.is_(None))
    )
    settings = request.app.state.settings
    if created >= settings.daily_example_limit:
        raise HTTPException(
            429, "Today's demo examples are used up. Please use an existing link or try tomorrow."
        )
    now, offset = None, 0
    if settings.live_example_clock:
        now = datetime.now(ZoneInfo(example_day()["timezone"]))
        if not LIVE_START <= now.hour * 60 + now.minute < LIVE_END:
            # The demo clock starts mid-morning and then moves with real time.
            demo = now.replace(hour=DEMO_CLOCK[0], minute=DEMO_CLOCK[1], second=0, microsecond=0)
            offset = round((demo - now).total_seconds() / 60)
            now = demo
    return create_demo(session, now, offset)
