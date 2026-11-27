from fastapi import APIRouter

from backend.app.api.auth import CustomerDelivery, StaffRun
from backend.app.api.dependencies import SessionDep
from backend.app.services.presenters import delivery_view
from backend.app.services.route import route_progress

router = APIRouter(prefix="/api")


@router.get("/operations")
def operations_context(run: StaffRun):
    return {"run_id": run.id, "service_date": run.service_date, "timezone": run.timezone}


@router.get("/customer")
def customer_context(delivery: CustomerDelivery, session: SessionDep):
    return {**delivery_view(session, delivery), "progress": route_progress(session, delivery)}
