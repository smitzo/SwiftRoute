import time
from dataclasses import dataclass
from typing import Literal

from openai import OpenAI, OpenAIError
from pydantic import BaseModel, ConfigDict, Field

from .config import Settings

FactKind = Literal[
    "delivery_window", "call_availability", "entrance", "receiver", "contact_preference", "question"
]


class FactValue(BaseModel):
    model_config = ConfigDict(extra="forbid")
    label: str = Field(max_length=400)
    start_minute: int | None = Field(default=None, ge=0, le=1440)
    end_minute: int | None = Field(default=None, ge=0, le=1440)
    service_date: str | None = None
    mode: (
        Literal[
            "unavailable_before",
            "unavailable_between",
            "available_after",
            "available_between",
            "unspecified",
        ]
        | None
    ) = None
    receiver: str | None = Field(default=None, max_length=120)
    condition: str | None = Field(default=None, max_length=240)


class ProposedFact(BaseModel):
    model_config = ConfigDict(extra="forbid")
    kind: FactKind
    value: FactValue
    quote: str = Field(min_length=1, max_length=2000)
    uncertain: bool


class Extraction(BaseModel):
    model_config = ConfigDict(extra="forbid")
    facts: list[ProposedFact] = Field(max_length=10)
    open_questions: list[str] = Field(max_length=8)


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
