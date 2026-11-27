import os
from dataclasses import dataclass, field


@dataclass(frozen=True)
class Settings:
    database_url: str = "sqlite:///./.data/swiftroute.db"
    openai_api_key: str = field(default="", repr=False)
    openai_model: str = ""
    inference_timeout: float = 20
    daily_call_limit: int = 100
    run_call_limit: int = 12
    delivery_call_limit: int = 4
    max_message_length: int = 2000
    app_env: str = "local"
    allowed_origins: tuple[str, ...] = ("http://localhost:5173", "http://127.0.0.1:5173")

    @classmethod
    def from_env(cls) -> "Settings":
        return cls(
            database_url=os.getenv("DATABASE_URL", cls.database_url),
            openai_api_key=os.getenv("OPENAI_API_KEY", ""),
            openai_model=os.getenv("OPENAI_MODEL", ""),
            inference_timeout=float(os.getenv("INFERENCE_TIMEOUT", "20")),
            daily_call_limit=int(os.getenv("DAILY_CALL_LIMIT", "100")),
            run_call_limit=int(os.getenv("RUN_CALL_LIMIT", "12")),
            delivery_call_limit=int(os.getenv("DELIVERY_CALL_LIMIT", "4")),
            app_env=os.getenv("APP_ENV", "local"),
            allowed_origins=tuple(
                x.strip()
                for x in os.getenv(
                    "ALLOWED_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"
                ).split(",")
                if x.strip()
            ),
        )

    @property
    def ai_configured(self) -> bool:
        return bool(self.openai_api_key and self.openai_model)
