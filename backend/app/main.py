import threading
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from backend.app.ai.client import OpenAIInterpreter
from backend.app.ai.pipeline import interpret_each, requeue_interrupted
from backend.app.api.routes.accounts import router as accounts_router
from backend.app.api.routes.context import router as access_router
from backend.app.api.routes.driver import router as driver_router
from backend.app.api.routes.examples import router as demo_router
from backend.app.api.routes.intake import router as intake_router
from backend.app.api.routes.operations import router as operations_router
from backend.app.api.routes.replies import router as replies_router
from backend.app.api.routes.review import router as review_router
from backend.app.api.routes.windows import router as windows_router
from backend.app.core.config import Settings
from backend.app.db.session import make_engine, make_sessions, migrate


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or Settings.from_env()
    if settings.app_env == "production" and settings.database_url.startswith("sqlite"):
        raise RuntimeError(
            "Production requires a durable DATABASE_URL; hosted SQLite is ephemeral."
        )
    engine = make_engine(settings.database_url)

    @asynccontextmanager
    async def lifespan(app):
        migrate(engine)
        # Replies a restart interrupted are read again, without blocking startup.
        interrupted = requeue_interrupted(app)
        if interrupted:
            threading.Thread(target=interpret_each, args=(app, interrupted), daemon=True).start()
        yield
        engine.dispose()

    app = FastAPI(title="SwiftRoute", version="0.1.0", lifespan=lifespan)
    app.state.settings = settings
    app.state.interpreter = OpenAIInterpreter(settings)
    app.state.engine = engine
    app.state.sessions = make_sessions(engine)
    app.include_router(demo_router)
    app.include_router(accounts_router)
    app.include_router(access_router)
    app.include_router(intake_router)
    app.include_router(operations_router)
    app.include_router(windows_router)
    app.include_router(review_router)
    app.include_router(driver_router)
    app.include_router(replies_router)

    @app.middleware("http")
    async def response_headers(request, call_next):
        response = await call_next(request)
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["X-Content-Type-Options"] = "nosniff"
        # The office shows the real customer and driver pages beside it; nobody else may frame.
        response.headers["X-Frame-Options"] = "SAMEORIGIN"
        response.headers["Content-Security-Policy"] = "frame-ancestors 'self'"
        if request.url.path.startswith(("/api/", "/health")):
            response.headers["Cache-Control"] = "no-store"
        elif request.url.path in {"/", "/customer", "/operations", "/driver", "/sw.js"}:
            response.headers["Cache-Control"] = "no-cache"
        return response

    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(settings.allowed_origins),
        allow_methods=["GET", "POST"],
        allow_headers=["Authorization", "Content-Type"],
    )

    @app.get("/health")
    def health() -> dict:
        return {"status": "ok", "synthetic_data": True, "ai_configured": settings.ai_configured}

    frontend = Path(__file__).resolve().parents[2] / "frontend" / "dist"
    if (frontend / "index.html").is_file():

        @app.get("/operations", include_in_schema=False)
        @app.get("/customer", include_in_schema=False)
        @app.get("/driver", include_in_schema=False)
        def frontend_page():
            return FileResponse(frontend / "index.html")

        app.mount("/", StaticFiles(directory=frontend, html=True), name="frontend")

    return app


app = create_app()
