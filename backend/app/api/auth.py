from typing import Annotated

from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select

from backend.app.api.dependencies import SessionDep
from backend.app.core.tokens import token_hash
from backend.app.db.models import AccountSession, Delivery, Driver, OfficeLink, Run

bearer = HTTPBearer(auto_error=False)
Credentials = Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]


def require_token(credentials: HTTPAuthorizationCredentials | None) -> str:
    if not credentials:
        raise HTTPException(401, "A valid delivery or staff link is required.")
    return credentials.credentials


def staff_run(credentials: Credentials, session: SessionDep) -> Run:
    digest = token_hash(require_token(credentials))
    run = session.scalar(select(Run).where(Run.staff_token_hash == digest))
    if run is None:
        # A signed-in account's link to one of its office days.
        run = session.scalar(
            select(Run)
            .join(OfficeLink, OfficeLink.run_id == Run.id)
            .where(OfficeLink.token_hash == digest)
        )
    if run is None:
        raise HTTPException(401, "This staff link is invalid.")
    return run


def customer_delivery(credentials: Credentials, session: SessionDep) -> Delivery:
    delivery = session.scalar(
        select(Delivery).where(Delivery.customer_token == require_token(credentials))
    )
    if delivery is None:
        raise HTTPException(401, "This delivery link is invalid.")
    return delivery


def driver_access(credentials: Credentials, session: SessionDep) -> Driver:
    driver = session.scalar(select(Driver).where(Driver.access_token == require_token(credentials)))
    if driver is None:
        raise HTTPException(401, "This driver link is invalid.")
    return driver


def signed_in(credentials: Credentials, session: SessionDep) -> AccountSession:
    if not credentials:
        raise HTTPException(401, "Sign in with your email first.")
    account_session = session.get(AccountSession, token_hash(credentials.credentials))
    if account_session is None:
        raise HTTPException(401, "You have been signed out. Sign in with your email again.")
    return account_session


StaffRun = Annotated[Run, Depends(staff_run)]
SignedIn = Annotated[AccountSession, Depends(signed_in)]
DriverAccess = Annotated[Driver, Depends(driver_access)]
CustomerDelivery = Annotated[Delivery, Depends(customer_delivery)]


def staff_delivery(delivery_id: str, run: Run, session) -> Delivery:
    delivery = session.scalar(
        select(Delivery).where(Delivery.id == delivery_id, Delivery.run_id == run.id)
    )
    if delivery is None:
        raise HTTPException(404, "Delivery not found in this example.")
    return delivery
