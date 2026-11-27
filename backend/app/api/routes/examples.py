from datetime import datetime, time, timezone
from typing import Annotated, Literal

from fastapi import APIRouter, Body, HTTPException, Request
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import func, select

from backend.app.api.dependencies import SessionDep
from backend.app.db.models import Run
from backend.app.services.examples import create_demo

router = APIRouter(prefix="/api")


class ExampleInput(BaseModel):
    """Name-only demo sign-up. No password: the name only labels the role in this example."""

    name: str | None = Field(default=None, max_length=60)
    role: Literal["dispatcher", "driver", "customer"] | None = None

    @field_validator("name")
    @classmethod
    def clean(cls, value):
        if value is None:
            return None
        value = " ".join(value.split())
        if any(not ch.isprintable() for ch in value):
            raise ValueError("Use letters, numbers and spaces only.")
        return value or None


@router.post("/examples", status_code=201)
def start_example(
    session: SessionDep,
    request: Request,
    payload: Annotated[ExampleInput | None, Body()] = None,
):
    # Example creation needs no account, so a daily cap protects the shared demo database.
    today = datetime.combine(datetime.now(timezone.utc).date(), time.min, tzinfo=timezone.utc)
    created = session.scalar(select(func.count(Run.id)).where(Run.created_at >= today))
    if created >= request.app.state.settings.daily_example_limit:
        raise HTTPException(
            429, "Today's demo examples are used up. Please use an existing link or try tomorrow."
        )
    payload = payload or ExampleInput()
    settings = request.app.state.settings
    now = None
    if settings.live_example_clock:
        from zoneinfo import ZoneInfo

        from backend.app.services.demo_data import example_day

        now = datetime.now(ZoneInfo(example_day()["timezone"]))
    return create_demo(session, payload.name, payload.role, now)
