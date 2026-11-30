import math
import os
from dataclasses import dataclass, field
from pathlib import Path
from urllib.parse import urlsplit

from dotenv import dotenv_values


def server_environment() -> dict[str, str]:
    """Read only an explicitly selected external file; process settings win."""
    values = {}
    filename = os.getenv("SWIFTROUTE_ENV_FILE", "").strip()
    if filename:
        path = Path(filename).expanduser()
        project = Path(__file__).resolve().parents[3]
        if not path.is_absolute() or path.resolve().is_relative_to(project):
            raise ValueError(
                "SWIFTROUTE_ENV_FILE must be an absolute path outside this repository."
            )
        if not path.is_file():
            raise ValueError(
                "SWIFTROUTE_ENV_FILE must point to an existing server environment file."
            )
        values.update(
            {key: value or "" for key, value in dotenv_values(path, interpolate=False).items()}
        )
    values.update(os.environ)
    return values


def number(values: dict[str, str], key: str, default: str, cast):
    try:
        return cast(values.get(key, default))
    except (ValueError, TypeError) as exc:
        raise ValueError(f"{key} must be a valid {cast.__name__}.") from exc


@dataclass(frozen=True)
class Settings:
    database_url: str = field(default="sqlite:///./.data/swiftroute.db", repr=False)
    openai_api_key: str = field(default="", repr=False)
    openai_model: str = ""
    # Any OpenAI-compatible server, e.g. a local model on an office computer.
    openai_base_url: str = ""
    inference_api: str = "responses"
    inference_timeout: float = 20
    daily_call_limit: int = 100
    run_call_limit: int = 20
    delivery_call_limit: int = 6
    daily_example_limit: int = 200
    daily_signup_limit: int = 200
    # Start example days "in progress" at the current local time (off in tests for determinism).
    live_example_clock: bool = False
    max_message_length: int = 2000
    app_env: str = "local"
    port: int = 8000
    allowed_origins: tuple[str, ...] = ("http://localhost:5173", "http://127.0.0.1:5173")

    def __post_init__(self):
        if self.app_env not in {"local", "production", "test"}:
            raise ValueError("APP_ENV must be local, production or test.")
        if self.inference_api not in {"responses", "chat"}:
            raise ValueError("INFERENCE_API must be responses or chat.")
        if self.openai_base_url:
            parsed = urlsplit(self.openai_base_url)
            if parsed.scheme not in {"http", "https"} or not parsed.netloc:
                raise ValueError("OPENAI_BASE_URL must be an http(s) URL.")
        if not self.database_url:
            raise ValueError("DATABASE_URL must not be empty.")
        if not math.isfinite(self.inference_timeout) or not 0 < self.inference_timeout <= 60:
            raise ValueError("INFERENCE_TIMEOUT must be greater than 0 and at most 60 seconds.")
        for key, value in (
            ("DAILY_CALL_LIMIT", self.daily_call_limit),
            ("RUN_CALL_LIMIT", self.run_call_limit),
            ("DELIVERY_CALL_LIMIT", self.delivery_call_limit),
            ("DAILY_EXAMPLE_LIMIT", self.daily_example_limit),
            ("DAILY_SIGNUP_LIMIT", self.daily_signup_limit),
        ):
            if value < 0:
                raise ValueError(f"{key} must be a nonnegative integer; 0 disables it.")
        if not 1 <= self.port <= 65535:
            raise ValueError("PORT must be between 1 and 65535.")
        for origin in self.allowed_origins:
            parsed = urlsplit(origin)
            if (
                parsed.scheme not in {"http", "https"}
                or not parsed.netloc
                or parsed.path
                or parsed.query
                or parsed.fragment
                or parsed.username
                or parsed.password
            ):
                raise ValueError("ALLOWED_ORIGINS must contain comma-separated HTTP(S) origins.")

    @classmethod
    def from_env(cls) -> "Settings":
        values = server_environment()
        return cls(
            database_url=values.get("DATABASE_URL", cls.database_url).strip(),
            openai_api_key=values.get("OPENAI_API_KEY", "").strip(),
            openai_model=values.get("OPENAI_MODEL", "").strip(),
            openai_base_url=values.get("OPENAI_BASE_URL", "").strip().rstrip("/"),
            inference_api=values.get("INFERENCE_API", "responses").strip() or "responses",
            inference_timeout=number(values, "INFERENCE_TIMEOUT", "20", float),
            daily_call_limit=number(values, "DAILY_CALL_LIMIT", "100", int),
            run_call_limit=number(values, "RUN_CALL_LIMIT", "20", int),
            delivery_call_limit=number(values, "DELIVERY_CALL_LIMIT", "6", int),
            daily_example_limit=number(values, "DAILY_EXAMPLE_LIMIT", "200", int),
            daily_signup_limit=number(values, "DAILY_SIGNUP_LIMIT", "200", int),
            live_example_clock=values.get("LIVE_EXAMPLE_CLOCK", "true").strip().lower()
            in {"1", "true", "yes", "on"},
            app_env=values.get("APP_ENV", "local").strip(),
            port=number(values, "PORT", "8000", int),
            allowed_origins=tuple(
                x.strip().rstrip("/")
                for x in values.get(
                    "ALLOWED_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"
                ).split(",")
                if x.strip()
            ),
        )

    @property
    def ai_configured(self) -> bool:
        # A local OpenAI-compatible server usually needs no key.
        return bool(self.openai_model and (self.openai_api_key or self.openai_base_url))
