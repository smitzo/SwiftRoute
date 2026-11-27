import time
from dataclasses import dataclass

from openai import OpenAI, OpenAIError

from backend.app.ai.schemas import Extraction
from backend.app.core.config import Settings


@dataclass
class Interpretation:
    extraction: Extraction
    input_tokens: int = 0
    output_tokens: int = 0
    latency_ms: int = 0


class InferenceUnavailable(Exception):
    pass


class OpenAIInterpreter:
    def __init__(self, settings: Settings, client=None):
        self.settings = settings
        self.client = client

    def interpret(self, system: str, context: str) -> Interpretation:
        if self.client is None:
            if not self.settings.ai_configured:
                raise InferenceUnavailable("not_configured")
            self.client = OpenAI(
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
                max_output_tokens=2400,
                store=False,
            )
        except OpenAIError as exc:
            raise InferenceUnavailable("provider_unavailable") from exc
        if response.status != "completed":
            raise InferenceUnavailable("incomplete_response")
        if response.output_parsed is None:
            raise InferenceUnavailable("refusal_or_invalid_output")
        usage = response.usage
        return Interpretation(
            extraction=response.output_parsed,
            input_tokens=getattr(usage, "input_tokens", 0) or 0,
            output_tokens=getattr(usage, "output_tokens", 0) or 0,
            latency_ms=round((time.monotonic() - started) * 1000),
        )
