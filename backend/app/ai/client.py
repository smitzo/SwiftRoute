import time
from dataclasses import dataclass

import openai
from pydantic import ValidationError

from backend.app.ai.schemas import Extraction
from backend.app.core.config import Settings


@dataclass
class Interpretation:
    extraction: Extraction
    input_tokens: int = 0
    output_tokens: int = 0
    latency_ms: int = 0


class InferenceUnavailable(Exception):
    """Carries only a short category, never provider text that may echo the request."""

    @property
    def category(self) -> str:
        return self.args[0] if self.args else "provider_error"


# Most specific first: a timeout is also a connection error.
ERROR_CATEGORIES = (
    (openai.APITimeoutError, "timeout"),
    (openai.APIConnectionError, "connection"),
    (openai.AuthenticationError, "auth"),
    (openai.PermissionDeniedError, "auth"),
    (openai.RateLimitError, "rate_limited"),
    (openai.NotFoundError, "model_not_found"),
    (openai.BadRequestError, "bad_request"),
    (openai.UnprocessableEntityError, "bad_request"),
    (openai.LengthFinishReasonError, "incomplete"),
    (openai.ContentFilterFinishReasonError, "refusal"),
    (openai.APIStatusError, "provider_error"),
)


def categorise(exc: Exception) -> str:
    if isinstance(exc, ValidationError):
        return "invalid_output"
    for kind, category in ERROR_CATEGORIES:
        if isinstance(exc, kind):
            return category
    return "provider_error"


class OpenAIInterpreter:
    def __init__(self, settings: Settings, client=None):
        self.settings = settings
        self.client = client

    def interpret(self, system: str, context: str) -> Interpretation:
        if self.client is None:
            if not self.settings.ai_configured:
                raise InferenceUnavailable("not_configured")
            self.client = openai.OpenAI(
                api_key=self.settings.openai_api_key,
                timeout=self.settings.inference_timeout,
                max_retries=0,
            )
        started = time.monotonic()
        try:
            response = self.client.responses.parse(
                model=self.settings.openai_model,
                input=[{"role": "system", "content": system}, {"role": "user", "content": context}],
                text_format=Extraction,
                # Reasoning models spend part of this budget before answering; an exhausted
                # budget is reported as "incomplete" rather than silently truncated.
                max_output_tokens=2400,
                store=False,
            )
        except (openai.OpenAIError, ValidationError) as exc:
            raise InferenceUnavailable(categorise(exc)) from exc
        if response.status != "completed":
            raise InferenceUnavailable("incomplete")
        if response.output_parsed is None:
            raise InferenceUnavailable("refusal")
        usage = response.usage
        return Interpretation(
            extraction=response.output_parsed,
            input_tokens=getattr(usage, "input_tokens", 0) or 0,
            output_tokens=getattr(usage, "output_tokens", 0) or 0,
            latency_ms=round((time.monotonic() - started) * 1000),
        )
