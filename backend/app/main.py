from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .access import router as access_router
from .ai import OpenAIInterpreter
from .config import Settings
from .database import make_engine, make_sessions, migrate
from .demo import router as demo_router
from .intake import router as intake_router
from .operations import router as operations_router
from .windows import router as windows_router


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or Settings.from_env()
    engine = make_engine(settings.database_url)

    @asynccontextmanager
    async def lifespan(_app):
        migrate(engine)
        yield
        engine.dispose()

    app = FastAPI(title="SwiftRoute", version="0.1.0", lifespan=lifespan)
    app.state.settings = settings
    app.state.interpreter = OpenAIInterpreter(settings)
    app.state.engine = engine
    app.state.sessions = make_sessions(engine)
    app.include_router(demo_router)
    app.include_router(access_router)
    app.include_router(intake_router)
    app.include_router(operations_router)
    app.include_router(windows_router)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(settings.allowed_origins),
        allow_methods=["GET", "POST"],
        allow_headers=["Authorization", "Content-Type"],
    )

    @app.get("/health")
    def health() -> dict:
        return {"status": "ok", "synthetic_data": True, "ai_configured": settings.ai_configured}

    return app


app = create_app()
