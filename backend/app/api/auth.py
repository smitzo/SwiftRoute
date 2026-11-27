from typing import Annotated

from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select

from backend.app.api.dependencies import SessionDep
from backend.app.core.tokens import token_hash
from backend.app.db.models import Delivery, Driver, Run

bearer = HTTPBearer(auto_error=False)
Credentials = Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]


def require_token(credentials: HTTPAuthorizationCredentials | None) -> str:
    if not credentials:
        raise HTTPException(401, "A valid delivery or staff link is required.")
    return credentials.credentials


def staff_run(credentials: Credentials, session: SessionDep) -> Run:
    run = session.scalar(
        select(Run).where(Run.staff_token_hash == token_hash(require_token(credentials)))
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


StaffRun = Annotated[Run, Depends(staff_run)]
DriverAccess = Annotated[Driver, Depends(driver_access)]
CustomerDelivery = Annotated[Delivery, Depends(customer_delivery)]


def staff_delivery(delivery_id: str, run: Run, session) -> Delivery:
    delivery = session.scalar(
        select(Delivery).where(Delivery.id == delivery_id, Delivery.run_id == run.id)
    )
    if delivery is None:
        raise HTTPException(404, "Delivery not found in this example.")
    return delivery
