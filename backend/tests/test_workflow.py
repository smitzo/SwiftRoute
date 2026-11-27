import pytest
from sqlalchemy import select
from test_review_regressions import example_context, proposed

from backend.app.db.models import Delivery, Message
from backend.app.services.demo_data import sample_replies


def test_json_demo_replies_are_scoped_preserved_and_repeat_safe(client):
    day, _, staff = example_context(client)
    first = client.post("/api/operations/demo-replies", headers=staff, json={})
    assert first.status_code == 200
    assert first.json()["loaded"] == len(sample_replies())
    again = client.post("/api/operations/demo-replies", headers=staff, json={})
    assert again.json()["loaded"] == 0
    assert again.json()["already_loaded"] == len(sample_replies())
    with client.app.state.sessions() as session:
        messages = session.scalars(
            select(Message).join(Delivery).where(Delivery.run_id == day["run_id"])
        ).all()
        assert {m.text for m in messages} == {sample["text"] for sample in sample_replies()}
        assert all(m.ai_state == "manual" for m in messages)
    _, _, other = example_context(client)
    assert client.post("/api/operations/demo-replies", headers=other, json={}).json()[
        "loaded"
    ] == len(sample_replies())


def test_driver_sees_only_confirmed_instructions_and_cannot_review(client):
    day, delivery, staff = example_context(client)
    driver = {"Authorization": "Bearer " + day["driver_token"]}
    customer = {"Authorization": "Bearer " + delivery["token"]}
    base = "/api/operations/deliveries/" + delivery["delivery_id"]
    message = client.post(
        "/api/customer/messages",
        headers=customer,
        json={"submission_id": "driver-privacy-msg", "text": "Use east gate"},
    ).json()
    fact = client.post(
        base + "/manual-facts",
        headers=staff,
        json={
            "message_id": message["id"],
            "kind": "entrance",
            "value": {"label": "Use east gate"},
            "quote": "Use east gate",
        },
    ).json()
    before = client.get("/api/driver", headers=driver).json()
    assert before["stops"][0]["driver_note"] == ""
    assert "customer_token" not in before["stops"][0]
    assert "messages" not in before["stops"][0]
    assert (
        client.post(
            base + f"/facts/{fact['id']}", headers=driver, json={"action": "confirm"}
        ).status_code
        == 401
    )
    assert (
        client.post(
            base + f"/facts/{fact['id']}", headers=staff, json={"action": "confirm"}
        ).status_code
        == 200
    )
    after = client.get("/api/driver", headers=driver).json()
    assert after["stops"][0]["driver_note"] == "Use east gate"
    assert [s["id"] for s in before["stops"]] == [s["id"] for s in after["stops"]]


@pytest.mark.parametrize("role", ["staff_token", "customer"])
def test_other_capabilities_cannot_use_driver_actions(client, role):
    day, delivery, _ = example_context(client)
    token = day[role] if role != "customer" else delivery["token"]
    headers = {"Authorization": "Bearer " + token}
    assert client.get("/api/driver", headers=headers).status_code == 401
    assert (
        client.post("/api/driver/order", headers=headers, json={"action": "time"}).status_code
        == 401
    )


def test_driver_cannot_complete_another_route(client):
    day, _, _ = example_context(client)
    _, foreign, _ = example_context(client)
    assert (
        client.post(
            "/api/driver/deliveries/" + foreign["delivery_id"] + "/delivered",
            headers={"Authorization": "Bearer " + day["driver_token"]},
            json={"note": "Handed over"},
        ).status_code
        == 404
    )


def test_window_acceptance_does_not_reorder_or_complete(client):
    day, delivery, staff = example_context(client)
    driver = {"Authorization": "Bearer " + day["driver_token"]}
    customer = {"Authorization": "Bearer " + delivery["token"]}
    base = "/api/operations/deliveries/" + delivery["delivery_id"]
    original = client.get("/api/driver", headers=driver).json()
    assert client.post(base + "/clarification", headers=staff, json={}).status_code == 200
    assert (
        client.post(
            "/api/customer/window",
            headers=customer,
            json={"start_minute": 1080, "end_minute": 1140},
        ).status_code
        == 422
    )
    requested = client.post(
        "/api/customer/window", headers=customer, json={"start_minute": 1020, "end_minute": 1080}
    ).json()
    assert requested["accepted_start"] == 600
    assert all("id" not in w for w in requested["window_requests"])  # customers get no IDs
    staff_view = client.get(base + "/case", headers=staff).json()["delivery"]
    pending = next(w for w in staff_view["window_requests"] if w["state"] == "pending")
    response = client.post(
        base + "/windows/" + pending["id"], headers=staff, json={"action": "accept"}
    )
    assert response.status_code == 200
    assert response.json()["accepted_start"] == 1020
    route = client.get("/api/driver", headers=driver).json()
    assert [s["id"] for s in route["stops"]] == [s["id"] for s in original["stops"]]
    assert route["stops"][0]["status"] == "out_for_delivery"
    assert (
        client.post(
            "/api/driver/deliveries/" + delivery["delivery_id"] + "/delivered",
            headers=driver,
            json={"note": "Handed to customer"},
        ).status_code
        == 200
    )
    assert client.get("/api/customer", headers=customer).json()["status"] == "delivered"


def test_submission_retry_after_completion_acknowledges_saved_reply(client):
    day, delivery, _ = example_context(client)
    customer = {"Authorization": "Bearer " + delivery["token"]}
    payload = {"submission_id": "late-acknowledgment", "text": "Use east gate"}
    original = client.post("/api/customer/messages", headers=customer, json=payload).json()
    client.post(
        "/api/driver/deliveries/" + delivery["delivery_id"] + "/delivered",
        headers={"Authorization": "Bearer " + day["driver_token"]},
        json={},
    )
    repeated = client.post("/api/customer/messages", headers=customer, json=payload)
    assert repeated.status_code == 200
    assert repeated.json()["id"] == original["id"]
    assert repeated.json()["duplicate"]
    assert (
        client.post(
            "/api/customer/messages",
            headers=customer,
            json={**payload, "submission_id": "new-after-handover"},
        ).status_code
        == 409
    )


def test_conditional_receiver_reaches_driver_without_pending_time(client):
    base, staff, fact = proposed(
        client,
        "receiver",
        {
            "label": "Reception may receive if absent",
            "receiver": "Reception",
            "condition": "Only if customer is absent",
        },
        "Reception can take it if I am absent",
    )
    response = client.post(base + f"/facts/{fact['id']}", headers=staff, json={"action": "confirm"})
    assert response.status_code == 200
    # The driver reads the label, which keeps the condition ("if absent").
    assert "Reception may receive if absent" in response.json()["delivery"]["driver_note"]
    assert response.json()["delivery"]["status"] == "out_for_delivery"
