import uvicorn

from backend.app.core.config import Settings

if __name__ == "__main__":
    settings = Settings.from_env()
    uvicorn.run("backend.app.main:app", host="0.0.0.0", port=settings.port)
