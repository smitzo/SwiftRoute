from datetime import datetime, time, timezone

from fastapi import APIRouter, HTTPException, Request
from sqlalchemy import func, select

from backend.app.api.dependencies import SessionDep
from backend.app.db.models import Run
from backend.app.services.examples import create_demo

router = APIRouter(prefix="/api")


@router.post("/examples", status_code=201)
def start_example(session: SessionDep, request: Request):
    # Example creation needs no account, so a daily cap protects the shared demo database.
    today = datetime.combine(datetime.now(timezone.utc).date(), time.min, tzinfo=timezone.utc)
    created = session.scalar(select(func.count(Run.id)).where(Run.created_at >= today))
    if created >= request.app.state.settings.daily_example_limit:
        raise HTTPException(
            429, "Today's demo examples are used up. Please use an existing link or try tomorrow."
        )
    return create_demo(session)
