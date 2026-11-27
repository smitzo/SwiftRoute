from fastapi import APIRouter

from backend.app.api.dependencies import SessionDep
from backend.app.services.examples import create_demo

router = APIRouter(prefix="/api")


@router.post("/examples", status_code=201)
def start_example(session: SessionDep):
    return create_demo(session)
