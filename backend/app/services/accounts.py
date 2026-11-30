"""Accounts keyed by email: one person is the same everywhere, whatever role they play."""

import re
import secrets
from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

from fastapi import HTTPException
from sqlalchemy import delete, func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from backend.app.core.tokens import token_hash
from backend.app.db.models import (
    Account,
    AccountSession,
    CaseEvent,
    Delivery,
    Driver,
    OfficeLink,
    Run,
    utcnow,
)
from backend.app.services.demo_data import example_day
from backend.app.services.driver_notes import clock

EMAIL = re.compile(r"[^@\s]+@[^@\s]+\.[^@\s.]+")
# An office plans at most this many deliveries a day in the shared demo database.
DAY_LIMIT = 60
PAST_DAYS, FUTURE_DAYS = 30, 90


def normalise_email(value: str) -> str:
    email = value.strip().lower()
    if len(email) > 254 or not EMAIL.fullmatch(email):
        raise ValueError("Enter an email address such as name@example.com.")
    return email


def clean_name(value: str | None) -> str | None:
    if value is None:
        return None
    name = " ".join(value.split())
    if any(not ch.isprintable() for ch in name):
        raise ValueError("Use letters, numbers and spaces only.")
    return name or None


def office_today() -> date:
    return datetime.now(ZoneInfo(example_day()["timezone"])).date()


def start_session(session: Session, account: Account) -> str:
    token = secrets.token_urlsafe(32)
    session.add(AccountSession(token_hash=token_hash(token), email=account.email))
    session.commit()
    return token


def sign_up(session: Session, email: str, name: str, daily_limit: int) -> Account:
    """Create the account, or claim one a dispatcher created by naming this email."""
    account = session.get(Account, email)
    if account is not None and account.signed_up_at is not None:
        raise HTTPException(409, "This email already has an account. Sign in instead.")
    midnight = datetime.combine(datetime.now(timezone.utc).date(), time.min, tzinfo=timezone.utc)
    today = session.scalar(
        select(func.count(Account.email)).where(Account.signed_up_at >= midnight)
    )
    if today >= daily_limit:
        raise HTTPException(429, "Today's sign-ups are used up. Please try again tomorrow.")
    try:
        if account is None:
            account = Account(email=email, name=name)
            session.add(account)
        account.name = name
        account.signed_up_at = utcnow()
        # The person's own name replaces whatever a dispatcher typed for them, everywhere.
        session.execute(update(Driver).where(Driver.email == email).values(name=name))
        session.execute(
            update(Delivery).where(Delivery.customer_email == email).values(customer_name=name)
        )
        session.execute(update(Run).where(Run.owner_email == email).values(staff_name=name))
        session.flush()
    except IntegrityError as exc:
        # The same email signed up at the same moment (a double click).
        session.rollback()
        raise HTTPException(409, "This email already has an account. Sign in instead.") from exc
    return account


def named_account(session: Session, email: str, name: str | None, role: str) -> Account:
    """The account for an email a dispatcher entered; a new email needs a name."""
    account = session.get(Account, email)
    if account is not None:
        return account
    if not name:
        raise HTTPException(422, f"{email} has no account yet. Add the {role}'s name.")
    account = Account(email=email, name=name)
    session.add(account)
    session.flush()
    return account


def parse_day(value: str | None) -> str:
    today = office_today()
    if not value:
        return today.isoformat()
    try:
        day = date.fromisoformat(value)
    except ValueError as exc:
        raise HTTPException(422, "Choose a date as YYYY-MM-DD.") from exc
    if not today - timedelta(days=PAST_DAYS) <= day <= today + timedelta(days=FUTURE_DAYS):
        raise HTTPException(
            422, f"Choose a day from {PAST_DAYS} days ago to {FUTURE_DAYS} days ahead."
        )
    return day.isoformat()


def office_day(session: Session, account: Account, day: str) -> Run:
    """The account's office for one day, created the first time it is opened."""
    query = select(Run).where(Run.owner_email == account.email, Run.service_date == day)
    run = session.scalar(query)
    if run is not None:
        return run
    run = Run(
        # Account offices open through office links; this staff token is never handed out.
        staff_token_hash=token_hash(secrets.token_urlsafe(32)),
        service_date=day,
        timezone=example_day()["timezone"],
        staff_name=account.name,
        owner_email=account.email,
    )
    session.add(run)
    try:
        session.commit()
    except IntegrityError:
        # Opened at the same moment elsewhere; use that office.
        session.rollback()
        run = session.scalar(query)
    return run


def office_link(session: Session, run: Run, account_session: AccountSession) -> str:
    token = secrets.token_urlsafe(32)
    session.add(
        OfficeLink(
            token_hash=token_hash(token), run_id=run.id, session_hash=account_session.token_hash
        )
    )
    session.commit()
    return token


def sign_out(session: Session, account_session: AccountSession) -> None:
    session.execute(delete(OfficeLink).where(OfficeLink.session_hash == account_session.token_hash))
    session.delete(account_session)
    session.commit()


def next_reference(session: Session, run: Run) -> str:
    references = session.scalars(select(Delivery.reference).where(Delivery.run_id == run.id))
    numbers = [int(r[3:]) for r in references if r.startswith("SR-") and r[3:].isdigit()]
    return f"SR-{max(numbers, default=100) + 1}"


def add_delivery(session: Session, run: Run, details: dict) -> Delivery:
    """Add a delivery to an account's office day and the assigned driver's route."""
    if run.owner_email is None:
        raise HTTPException(
            403, "This one-click example has a fixed list. Sign in with your email to add one."
        )
    count = session.scalar(select(func.count(Delivery.id)).where(Delivery.run_id == run.id))
    if count >= DAY_LIMIT:
        raise HTTPException(409, f"This day already has {DAY_LIMIT} deliveries, the demo limit.")
    driver_email = details["driver_email"]
    driver = session.scalar(
        select(Driver).where(Driver.run_id == run.id, Driver.email == driver_email)
    )
    # A driver new to this day gets the shift from the form; otherwise their shift stands.
    shift = (
        (driver.shift_start, driver.shift_end)
        if driver
        else (details["shift_start"], details["shift_end"])
    )
    start, end = details["window_start"], details["window_end"]
    if start is not None and (start < shift[0] or end > shift[1]):
        who = driver.name if driver else "The driver"
        raise HTTPException(
            422,
            f"{who}'s shift that day is {clock(shift[0])}–{clock(shift[1])}. "
            "Choose a time inside it.",
        )
    # A double submit can race on the new account, the new driver or the next reference;
    # whichever insert loses, the visitor gets a clear "try again" instead of a 500.
    try:
        customer = named_account(
            session, details["customer_email"], details["customer_name"], "customer"
        )
        if driver is None:
            person = named_account(session, driver_email, details["driver_name"], "driver")
            driver = Driver(
                run_id=run.id,
                name=person.name,
                email=person.email,
                city=details["city"],
                shift_start=shift[0],
                shift_end=shift[1],
                access_token=secrets.token_urlsafe(32),
            )
            session.add(driver)
            session.flush()
        last = session.scalar(
            select(func.max(Delivery.position)).where(Delivery.driver_id == driver.id)
        )
        delivery = Delivery(
            run_id=run.id,
            driver_id=driver.id,
            reference=next_reference(session, run),
            customer_name=customer.name,
            customer_email=customer.email,
            address=details["address"],
            neighborhood=details["area"],
            customer_token=secrets.token_urlsafe(32),
            planned_start=start,
            planned_end=end,
            accepted_start=start,
            accepted_end=end,
            position=(last + 1) if last is not None else 0,
        )
        session.add(delivery)
        session.flush()
        session.add(
            CaseEvent(
                run_id=run.id,
                delivery_id=delivery.id,
                kind="delivery_created",
                payload={"reference": delivery.reference, "driver": driver.name},
            )
        )
        session.commit()
    except IntegrityError as exc:
        session.rollback()
        raise HTTPException(
            409, "Another delivery was added at the same moment. Please try again."
        ) from exc
    return delivery


def upcoming_first(rows, day_of):
    """Today and later days first (soonest first), then earlier days (latest first)."""
    today = office_today().isoformat()
    ahead = sorted((r for r in rows if day_of(r) >= today), key=day_of)
    past = sorted((r for r in rows if day_of(r) < today), key=day_of, reverse=True)
    return ahead + past
