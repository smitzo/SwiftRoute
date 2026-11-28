from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import func, select

from backend.app.api.auth import SignedIn
from backend.app.api.dependencies import SessionDep
from backend.app.db.models import Account, Delivery, Driver, Run
from backend.app.services.accounts import (
    clean_name,
    normalise_email,
    office_day,
    office_link,
    parse_day,
    sign_out,
    sign_up,
    start_session,
    upcoming_first,
)
from backend.app.services.presenters import is_late

router = APIRouter(prefix="/api/account")


class SignInInput(BaseModel):
    email: str = Field(max_length=320)

    @field_validator("email")
    @classmethod
    def email_key(cls, value):
        return normalise_email(value)


class SignUpInput(SignInInput):
    name: str = Field(max_length=80)

    @field_validator("name")
    @classmethod
    def person_name(cls, value):
        name = clean_name(value)
        if not name:
            raise ValueError("Enter your name.")
        return name


class OfficeInput(BaseModel):
    date: str | None = Field(default=None, max_length=10)


def signed_in_view(account: Account, token: str) -> dict:
    return {"token": token, "email": account.email, "name": account.name}


@router.post("/signup", status_code=201)
def create_account(payload: SignUpInput, request: Request, session: SessionDep):
    limit = request.app.state.settings.daily_signup_limit
    account = sign_up(session, payload.email, payload.name, limit)
    return signed_in_view(account, start_session(session, account))


@router.post("/signin")
def sign_in(payload: SignInInput, session: SessionDep):
    # Email only, as agreed for this demo: there is no password and nothing is verified.
    account = session.get(Account, payload.email)
    if account is None:
        raise HTTPException(404, "No account uses this email yet. Sign up first.")
    return signed_in_view(account, start_session(session, account))


@router.post("/signout")
def end_session(account_session: SignedIn, session: SessionDep):
    sign_out(session, account_session)
    return {"signed_out": True}


@router.post("/office")
def open_office(payload: OfficeInput, account_session: SignedIn, session: SessionDep):
    """A link to the account's office for one day (today when no date is given)."""
    account = session.get(Account, account_session.email)
    run = office_day(session, account, parse_day(payload.date))
    return {"date": run.service_date, "token": office_link(session, run, account_session)}


@router.get("")
def account_overview(account_session: SignedIn, session: SessionDep):
    """Everything linked to this email: its office days, its routes and its deliveries."""
    email = account_session.email
    account = session.get(Account, email)
    offices = session.scalars(select(Run).where(Run.owner_email == email)).all()
    counts = dict(
        session.execute(
            select(Delivery.run_id, func.count(Delivery.id))
            .where(Delivery.run_id.in_([r.id for r in offices]))
            .group_by(Delivery.run_id)
        ).all()
    )
    routes = session.execute(
        select(Driver, Run).join(Run, Run.id == Driver.run_id).where(Driver.email == email)
    ).all()
    deliveries = session.execute(
        select(Delivery, Run, Driver)
        .join(Run, Run.id == Delivery.run_id)
        .join(Driver, Driver.id == Delivery.driver_id)
        .where(Delivery.customer_email == email)
    ).all()
    owners = {
        a.email: a.name
        for a in session.scalars(
            select(Account).where(
                Account.email.in_(
                    {run.owner_email for _, run in routes}
                    | {run.owner_email for _, run, _ in deliveries}
                )
            )
        )
    }

    def route_row(driver, run):
        stops = session.scalars(select(Delivery.status).where(Delivery.driver_id == driver.id))
        statuses = list(stops)
        return {
            "date": run.service_date,
            "office": owners.get(run.owner_email),
            "city": driver.city,
            "shift_start": driver.shift_start,
            "shift_end": driver.shift_end,
            "stops": len(statuses),
            "delivered": statuses.count("delivered"),
            "token": driver.access_token,
        }

    return {
        "email": account.email,
        "name": account.name,
        "today": parse_day(None),
        "offices": [
            {"date": run.service_date, "deliveries": counts.get(run.id, 0)}
            for run in upcoming_first(offices, lambda r: r.service_date)
        ],
        "routes": [
            route_row(driver, run)
            for driver, run in upcoming_first(routes, lambda row: row[1].service_date)
        ],
        "deliveries": [
            {
                "reference": delivery.reference,
                "date": run.service_date,
                "address": delivery.address,
                "neighborhood": delivery.neighborhood,
                "status": delivery.status,
                "late": is_late(run, delivery),
                "accepted_start": delivery.accepted_start,
                "accepted_end": delivery.accepted_end,
                "driver": driver.name,
                "office": owners.get(run.owner_email),
                "token": delivery.customer_token,
            }
            for delivery, run, driver in upcoming_first(deliveries, lambda row: row[1].service_date)
        ],
    }
