from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from .access import router as access_router
from .ai import OpenAIInterpreter
from .config import Settings
from .database import make_engine, make_sessions, migrate
from .demo import router as demo_router
from .intake import router as intake_router
from .operations import router as operations_router
from .review import router as review_router
from .windows import router as windows_router


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or Settings.from_env()
    if settings.app_env == "production" and settings.database_url.startswith("sqlite"):
        raise RuntimeError(
            "Production requires a durable DATABASE_URL; hosted SQLite is ephemeral."
        )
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
    app.include_router(review_router)

    @app.middleware("http")
    async def response_headers(request, call_next):
        response = await call_next(request)
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        if request.url.path.startswith(("/api/", "/health")):
            response.headers["Cache-Control"] = "no-store"
        elif request.url.path in {"/", "/customer", "/operations", "/sw.js"}:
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
        def frontend_page():
            return FileResponse(frontend / "index.html")

        app.mount("/", StaticFiles(directory=frontend, html=True), name="frontend")

    return app


app = create_app()
