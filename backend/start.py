import logging

import uvicorn

from backend.app.core.config import Settings

if __name__ == "__main__":
    settings = Settings.from_env()
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s %(message)s")
    uvicorn.run("backend.app.main:app", host="0.0.0.0", port=settings.port)
