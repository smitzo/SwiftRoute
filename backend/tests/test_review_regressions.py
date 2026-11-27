from datetime import timedelta

import pytest
from sqlalchemy import select

from backend.app.ai.pipeline import is_retryable
from backend.app.core.config import Settings
from backend.app.db.models import Message, utcnow


def example_context(client):
    day = client.post("/api/examples").json()
    delivery = day["customer_links"][0]
    return day, delivery, {"Authorization": "Bearer " + day["staff_token"]}


def proposed(client, kind, value, text):
    _, delivery, staff = example_context(client)
    customer = {"Authorization": "Bearer " + delivery["token"]}
    message = client.post(
        "/api/customer/messages",
        headers=customer,
        json={
            "submission_id": "regression-message",
            "text": text,
        },
    ).json()
    base = f"/api/operations/deliveries/{delivery['delivery_id']}"
    fact = client.post(
        base + "/manual-facts",
        headers=staff,
        json={
            "message_id": message["id"],
            "kind": kind,
            "value": value,
            "quote": text,
        },
    )
    assert fact.status_code == 201
    return base, staff, fact.json()


@pytest.mark.parametrize(
    "mode,start,end",
    [
        ("unavailable_before", 600, None),
        ("available_before", 600, None),
        ("unavailable_after", None, 900),
        ("available_after", None, 900),
        ("unavailable_between", None, 900),
        ("available_between", 600, None),
    ],
)
def test_incomplete_call_instruction_cannot_be_confirmed(client, mode, start, end):
    base, staff, fact = proposed(
        client,
        "call_availability",
        {
            "label": "Customer call availability",
            "mode": mode,
            "start_minute": start,
            "end_minute": end,
        },
        "Call availability needs checking",
    )
    response = client.post(base + f"/facts/{fact['id']}", headers=staff, json={"action": "confirm"})
    assert response.status_code == 422


def test_explicit_no_signature_permission_is_not_reversed(client):
    base, staff, fact = proposed(
        client,
        "receiver",
        {
            "label": "Guard may sign for the parcel",
            "receiver": "Guard",
        },
        "The guard can receive it but he can't sign for it.",
    )
    response = client.post(base + f"/facts/{fact['id']}", headers=staff, json={"action": "confirm"})
    assert response.status_code == 422


def test_correct_receiver_restriction_can_be_confirmed(client):
    base, staff, fact = proposed(
        client,
        "receiver",
        {
            "label": "Guard may receive but cannot sign",
            "receiver": "Guard",
            "condition": "Cannot sign for the parcel",
        },
        "The guard can receive it but he can't sign for it.",
    )
    response = client.post(base + f"/facts/{fact['id']}", headers=staff, json={"action": "confirm"})
    assert response.status_code == 200
    assert "Cannot sign" in response.json()["delivery"]["driver_note"]


def test_saved_but_abandoned_pending_message_can_be_retried():
    message = Message(
        ai_state="pending", received_at=utcnow() - timedelta(hours=1), ai_claimed_at=None
    )
    assert is_retryable(
        message, Settings(openai_api_key="synthetic-test", openai_model="synthetic")
    )


def test_fresh_pending_message_is_not_retried():
    message = Message(ai_state="pending", received_at=utcnow(), ai_claimed_at=None)
    assert not is_retryable(
        message, Settings(openai_api_key="synthetic-test", openai_model="synthetic")
    )


def test_long_reply_is_preserved_for_manual_review(client):
    _, delivery, _ = example_context(client)
    response = client.post(
        "/api/customer/messages",
        headers={"Authorization": "Bearer " + delivery["token"]},
        json={"submission_id": "long-reply-regression", "text": "x" * 2001},
    )
    assert response.status_code == 201
    with client.app.state.sessions() as session:
        message = session.scalar(select(Message).where(Message.id == response.json()["id"]))
        assert len(message.text) == 2001
        assert message.ai_state == "manual"
