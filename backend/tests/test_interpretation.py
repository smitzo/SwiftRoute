from dataclasses import replace
from datetime import timedelta
from types import SimpleNamespace

import pytest
from sqlalchemy import func, select
from test_review_regressions import example_context

from backend.app.ai.client import InferenceUnavailable, Interpretation, OpenAIInterpreter
from backend.app.ai.pipeline import interpret_message
from backend.app.ai.proposals import resolve_clock
from backend.app.ai.schemas import Extraction
from backend.app.core.config import Settings
from backend.app.db.models import Delivery, Fact, InferenceCall, Message, Run, utcnow


def output():
    return Interpretation(
        Extraction.model_validate(
            {
                "facts": [
                    {
                        "kind": "entrance",
                        "quote": "east gate",
                        "uncertain": False,
                        "value": {"label": "East gate"},
                    }
                ],
                "open_questions": [],
            }
        ),
        input_tokens=15,
        output_tokens=10,
        latency_ms=1,
    )


def seed_pending(client):
    day, delivery, _ = example_context(client)
    with client.app.state.sessions() as session:
        message = Message(
            delivery_id=delivery["delivery_id"],
            submission_id="inference-test-message",
            text="Use east gate",
            source="customer",
            original_sent_at=utcnow(),
        )
        session.add(message)
        session.commit()
        mid = message.id
    client.app.state.settings = replace(
        client.app.state.settings, openai_api_key="synthetic-test", openai_model="synthetic"
    )
    return day, delivery, mid


def test_pipeline_saves_grounded_proposals_and_counts_once(client):
    _, delivery, mid = seed_pending(client)

    class Provider:
        calls = 0

        def interpret(self, *args):
            self.calls += 1
            return output()

    provider = Provider()
    client.app.state.interpreter = provider
    interpret_message(client.app, mid)
    interpret_message(client.app, mid)
    with client.app.state.sessions() as session:
        assert session.get(Message, mid).ai_state == "processed"
        assert session.scalar(select(func.count()).select_from(Fact)) == 1
        assert session.get(Delivery, delivery["delivery_id"]).calls_used == 1
    assert provider.calls == 1


@pytest.mark.parametrize("fail", [False, True])
def test_old_attempt_cannot_overwrite_new_claim(client, fail):
    _, _, mid = seed_pending(client)

    class Provider:
        def interpret(self, *args):
            with client.app.state.sessions() as session:
                message = session.get(Message, mid)
                message.ai_claimed_at = utcnow() + timedelta(seconds=1)
                session.commit()
            if fail:
                raise InferenceUnavailable("timeout")
            return output()

    client.app.state.interpreter = Provider()
    interpret_message(client.app, mid)
    with client.app.state.sessions() as session:
        assert session.get(Message, mid).ai_state == "processing"
        assert session.scalar(select(func.count()).select_from(Fact)) == 0


def test_completion_during_inference_discards_proposals(client):
    _, delivery, mid = seed_pending(client)

    class Provider:
        def interpret(self, *args):
            with client.app.state.sessions() as session:
                session.get(Delivery, delivery["delivery_id"]).status = "delivered"
                session.commit()
            return output()

    client.app.state.interpreter = Provider()
    interpret_message(client.app, mid)
    with client.app.state.sessions() as session:
        assert session.scalar(select(func.count()).select_from(Fact)) == 0
        assert session.scalar(select(InferenceCall)).state == "obsolete"


def test_limit_reached_preserves_message_and_does_not_call_provider(client):
    _, _, mid = seed_pending(client)
    client.app.state.settings = replace(client.app.state.settings, daily_call_limit=0)

    class Provider:
        def interpret(self, *args):
            raise AssertionError("Provider must not be called")

    client.app.state.interpreter = Provider()
    interpret_message(client.app, mid)
    with client.app.state.sessions() as session:
        assert session.get(Message, mid).ai_state == "manual"
        assert session.get(Message, mid).text == "Use east gate"
        assert session.scalar(select(Run)).calls_used == 0


@pytest.mark.parametrize("status,parsed", [("incomplete", None), ("completed", None)])
def test_adapter_rejects_incomplete_or_refused_output(status, parsed):
    responses = SimpleNamespace(
        parse=lambda **kwargs: SimpleNamespace(status=status, output_parsed=parsed)
    )
    adapter = OpenAIInterpreter(Settings(), client=SimpleNamespace(responses=responses))
    with pytest.raises(InferenceUnavailable):
        adapter.interpret("system", "synthetic")


@pytest.mark.parametrize(
    "text,expected",
    [
        ("3", 900),
        ("6", 1080),
        ("09:30", 570),
        ("3 pm", 900),
        ("noon", 720),
        ("25:00", None),
        ("evening", None),
    ],
)
def test_clock_resolution(text, expected):
    assert resolve_clock(text, 540, 1080) == expected
