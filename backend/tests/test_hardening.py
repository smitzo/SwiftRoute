"""Review findings: clashes and bad input get a clear 4xx, nothing stays stuck, the demo holds."""

from dataclasses import replace
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import pytest
from test_accounts import NEW, auth, office, sign_up

from backend.app.ai.pipeline import interpret_each, requeue_interrupted
from backend.app.api.routes import examples
from backend.app.db.models import Message, utcnow
from backend.app.services import accounts


def test_double_sign_up_is_refused_not_a_server_error(client, monkeypatch):
    sign_up(client, "asha@example.com", "Asha")
    with client.app.state.sessions() as session:
        # The second request checked before the first one committed.
        monkeypatch.setattr(session, "get", lambda *args, **kwargs: None)
        with pytest.raises(accounts.HTTPException) as refused:
            accounts.sign_up(session, "asha@example.com", "Asha", 200)
    assert refused.value.status_code == 409


def test_new_delivery_clash_is_refused_not_a_server_error(client, monkeypatch):
    link = office(client, sign_up(client, "office@example.com", "Dev"))
    first = client.post("/api/operations/deliveries", headers=auth(link), json=NEW)
    assert first.status_code == 201, first.text
    # Two submits at once are both given the same next reference.
    monkeypatch.setattr(accounts, "next_reference", lambda session, run: "SR-101")
    second = client.post("/api/operations/deliveries", headers=auth(link), json=NEW)
    assert second.status_code == 409


@pytest.mark.parametrize(
    "times",
    [
        {"window_start": -60, "window_end": 60},
        {"window_start": 600, "window_end": 99999},
        {"window_start": None, "window_end": None, "shift_start": -1, "shift_end": 5000},
    ],
)
def test_raw_minutes_outside_the_day_are_refused(client, times):
    link = office(client, sign_up(client, "office@example.com", "Dev"))
    response = client.post("/api/operations/deliveries", headers=auth(link), json=NEW | times)
    assert response.status_code == 422


def interrupted_reply(client, state):
    day = client.post("/api/examples").json()
    link = day["customer_links"][0]
    with client.app.state.sessions() as session:
        message = Message(
            delivery_id=link["delivery_id"],
            submission_id=f"interrupted-{state}",
            text="Use the east gate",
            source="customer",
            original_sent_at=utcnow(),
            ai_state=state,
            ai_claimed_at=utcnow() - timedelta(hours=2) if state == "processing" else None,
        )
        session.add(message)
        session.commit()
        return day, link, message.id


@pytest.mark.parametrize("state", ["pending", "processing"])
def test_a_restart_reads_interrupted_replies_again(client, state):
    _, _, mid = interrupted_reply(client, state)
    ids = requeue_interrupted(client.app)
    assert ids == [mid]
    interpret_each(client.app, ids)
    with client.app.state.sessions() as session:
        # Without a model the reply settles as manual review instead of "reading" forever.
        assert session.get(Message, mid).ai_state == "manual"
    assert requeue_interrupted(client.app) == []


def test_a_stalled_reply_can_be_cleared_without_a_model(client):
    day, link, mid = interrupted_reply(client, "pending")
    with client.app.state.sessions() as session:
        message = session.get(Message, mid)
        message.received_at = utcnow() - timedelta(hours=2)
        session.commit()
    base = f"/api/operations/deliveries/{link['delivery_id']}/messages/{mid}"
    staff = auth(day["staff_token"])
    retried = client.post(f"{base}/retry", headers=staff)
    assert retried.status_code == 200, retried.text
    with client.app.state.sessions() as session:
        assert session.get(Message, mid).ai_state == "manual"
    assert client.post(f"{base}/handled", headers=staff).status_code == 200


def test_draft_reply_failure_is_a_clear_503(client):
    day = client.post("/api/examples").json()
    link = day["customer_links"][0]
    message = client.post(
        "/api/customer/messages",
        headers=auth(link["token"]),
        json={"submission_id": "draft-failure-01", "text": "Where is my parcel?"},
    ).json()
    client.app.state.settings = replace(
        client.app.state.settings, openai_api_key="synthetic-test", openai_model="synthetic"
    )

    class Broken:
        def structured(self, *args):
            raise IndexError("a compatible server returned no choices")

    client.app.state.interpreter = Broken()
    response = client.post(
        f"/api/operations/deliveries/{link['delivery_id']}/messages/{message['id']}/draft-reply",
        headers=auth(day["staff_token"]),
    )
    assert response.status_code == 503


def frozen_at(hour, minute):
    class Frozen(datetime):
        @classmethod
        def now(cls, tz=None):
            return datetime(2026, 12, 15, hour, minute, tzinfo=ZoneInfo("Asia/Kolkata")).astimezone(
                tz
            )

    return Frozen


@pytest.mark.parametrize(("hour", "minute", "demo_clock"), [(10, 15, None), (15, 30, "11:30")])
def test_the_would_fail_stop_holds_at_any_hour(client, monkeypatch, hour, minute, demo_clock):
    client.app.state.settings = replace(client.app.state.settings, live_example_clock=True)
    monkeypatch.setattr(examples, "datetime", frozen_at(hour, minute))
    day = client.post("/api/examples").json()
    board = client.get("/api/operations/stops", headers=auth(day["staff_token"])).json()
    stop = next(s for s in board["stops"] if s["reference"] == "SR-145")
    # Booked 14:00-15:00; the sample reply says "home only after 4", so it would fail.
    assert (stop["accepted_start"], stop["accepted_end"]) == (14 * 60, 15 * 60)
    assert (board["demo_clock"] is not None) == (demo_clock is not None)
