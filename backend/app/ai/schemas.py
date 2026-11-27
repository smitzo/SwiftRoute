from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

FactKind = Literal[
    "delivery_window", "call_availability", "entrance", "receiver", "contact_preference", "question"
]
TimeMode = Literal[
    "unavailable_before",
    "unavailable_after",
    "unavailable_between",
    "available_before",
    "available_after",
    "available_between",
    "unspecified",
]


class FactValue(BaseModel):
    """Stored and staff-edited value: times are local minutes after midnight."""

    model_config = ConfigDict(extra="forbid")
    label: str = Field(max_length=400)
    start_minute: int | None = Field(default=None, ge=0, le=1440)
    end_minute: int | None = Field(default=None, ge=0, le=1440)
    service_date: str | None = None
    mode: TimeMode | None = None
    receiver: str | None = Field(default=None, max_length=120)
    condition: str | None = Field(default=None, max_length=240)


class ModelFactValue(BaseModel):
    """Model output: times are copied as written; code converts them to minutes."""

    model_config = ConfigDict(extra="forbid")
    label: str = Field(max_length=400)
    start_time: str | None = Field(default=None, max_length=40)
    end_time: str | None = Field(default=None, max_length=40)
    service_date: str | None = None
    mode: TimeMode | None = None
    receiver: str | None = Field(default=None, max_length=120)
    condition: str | None = Field(default=None, max_length=240)


class ProposedFact(BaseModel):
    model_config = ConfigDict(extra="forbid")
    kind: FactKind
    value: ModelFactValue
    quote: str = Field(min_length=1, max_length=2000)
    uncertain: bool


class Extraction(BaseModel):
    model_config = ConfigDict(extra="forbid")
    facts: list[ProposedFact] = Field(max_length=10)
    open_questions: list[str] = Field(max_length=8)
