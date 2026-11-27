from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select

from .demo import token_hash
from .dependencies import SessionDep
from .models import Delivery, Run
from .views import delivery_view

router = APIRouter(prefix="/api")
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


StaffRun = Annotated[Run, Depends(staff_run)]
CustomerDelivery = Annotated[Delivery, Depends(customer_delivery)]


def staff_delivery(delivery_id: str, run: Run, session) -> Delivery:
    delivery = session.scalar(
        select(Delivery).where(Delivery.id == delivery_id, Delivery.run_id == run.id)
    )
    if delivery is None:
        raise HTTPException(404, "Delivery not found in this example.")
    return delivery


@router.get("/operations")
def operations_context(run: StaffRun):
    return {"run_id": run.id, "service_date": run.service_date, "timezone": run.timezone}


@router.get("/customer")
def customer_context(delivery: CustomerDelivery, session: SessionDep):
    return delivery_view(session, delivery)
