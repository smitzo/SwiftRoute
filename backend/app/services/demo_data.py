import json
from functools import cache
from pathlib import Path

DATA = Path(__file__).resolve().parents[1] / "demo_data"


def minutes(clock: str) -> int:
    hours, mins = clock.split(":")
    return int(hours) * 60 + int(mins)


@cache
def example_day() -> dict:
    return json.loads((DATA / "example_day.json").read_text(encoding="utf-8"))


@cache
def sample_replies() -> list[dict]:
    return json.loads((DATA / "sample_replies.json").read_text(encoding="utf-8"))["replies"]
