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
        parsed, usage, latency = self.structured(system, context, Extraction)
        return Interpretation(
            extraction=parsed, input_tokens=usage[0], output_tokens=usage[1], latency_ms=latency
        )

    def structured(self, system: str, context: str, schema):
        """One bounded call returning `schema`, plus (input, output) tokens and latency in ms."""
        if self.client is None:
            if not self.settings.ai_configured:
                raise InferenceUnavailable("not_configured")
            self.client = openai.OpenAI(
                api_key=self.settings.openai_api_key or "not-needed",
                # Explicit default: the SDK would otherwise read OPENAI_BASE_URL from the
                # environment, which Compose sets to an empty string when it is not configured.
                base_url=self.settings.openai_base_url or "https://api.openai.com/v1",
                timeout=self.settings.inference_timeout,
                max_retries=0,
            )
        started = time.monotonic()
        messages = [{"role": "system", "content": system}, {"role": "user", "content": context}]
        try:
            if self.settings.inference_api == "chat":
                parsed, usage = self._chat(messages, schema)
            else:
                parsed, usage = self._responses(messages, schema)
        except (openai.OpenAIError, ValidationError) as exc:
            raise InferenceUnavailable(categorise(exc)) from exc
        return parsed, usage, round((time.monotonic() - started) * 1000)

    def _responses(self, messages, schema):
        response = self.client.responses.parse(
            model=self.settings.openai_model,
            input=messages,
            text_format=schema,
            # Reasoning models spend part of this budget before answering; an exhausted
            # budget is reported as "incomplete" rather than silently truncated.
            max_output_tokens=2400,
            store=False,
        )
        if response.status != "completed":
            raise InferenceUnavailable("incomplete")
        if response.output_parsed is None:
            raise InferenceUnavailable("refusal")
        usage = response.usage
        return response.output_parsed, (
            getattr(usage, "input_tokens", 0) or 0,
            getattr(usage, "output_tokens", 0) or 0,
        )

    def _chat(self, messages, schema):
        """Chat Completions structured output: what most OpenAI-compatible servers offer."""
        completion = self.client.chat.completions.parse(
            model=self.settings.openai_model,
            messages=messages,
            response_format=schema,
            max_tokens=2400,
        )
        choice = completion.choices[0]
        if choice.finish_reason == "length":
            raise InferenceUnavailable("incomplete")
        if choice.message.parsed is None:
            raise InferenceUnavailable("refusal")
        usage = completion.usage
        return choice.message.parsed, (
            getattr(usage, "prompt_tokens", 0) or 0,
            getattr(usage, "completion_tokens", 0) or 0,
        )
