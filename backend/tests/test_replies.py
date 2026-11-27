from sqlalchemy import select

from backend.app.db.models import TeamReply


def setup(client):
    day = client.post("/api/examples").json()
    staff = {"Authorization": "Bearer " + day["staff_token"]}
    link = day["customer_links"][0]
    customer = {"Authorization": "Bearer " + link["token"]}
    message = client.post(
        "/api/customer/messages",
        headers=customer,
        json={"submission_id": "reply-test-0001", "text": "Can I change the address?"},
    ).json()
    return day, staff, link, customer, message


def test_reply_cannot_point_at_another_deliverys_message(client):
    day, staff, link, _, message = setup(client)
    other_day, other_staff, other_link, _, _ = setup(client)
    response = client.post(
        f"/api/operations/deliveries/{other_link['delivery_id']}/replies",
        headers=other_staff,
        json={"text": "We'll check.", "message_id": message["id"]},
    )
    assert response.status_code == 404
    with client.app.state.sessions() as session:
        assert session.scalars(select(TeamReply)).all() == []


def stage_of(client, staff, delivery_id):
    stops = client.get("/api/operations/stops", headers=staff).json()["stops"]
    return next(s for s in stops if s["id"] == delivery_id)["stage"]


def test_holding_reply_keeps_the_delivery_open_until_answered(client):
    _, staff, link, _, message = setup(client)
    base = f"/api/operations/deliveries/{link['delivery_id']}"
    assert stage_of(client, staff, link["delivery_id"]) == "to_approve"
    holding = client.post(
        base + "/replies",
        headers=staff,
        json={
            "text": "We'll check the address change.",
            "message_id": message["id"],
            "follow_up": True,
        },
    )
    assert holding.status_code == 201 and holding.json()["follow_up"] is True
    assert stage_of(client, staff, link["delivery_id"]) == "to_approve"
    client.post(
        base + "/replies",
        headers=staff,
        json={"text": "The address cannot be changed today, sorry.", "message_id": message["id"]},
    )
    assert stage_of(client, staff, link["delivery_id"]) == "ready"


def test_holding_reply_keeps_work_open_even_after_facts_are_confirmed(client):
    _, staff, link, _, message = setup(client)
    base = f"/api/operations/deliveries/{link['delivery_id']}"
    fact = client.post(
        base + "/manual-facts",
        headers=staff,
        json={
            "message_id": message["id"],
            "kind": "entrance",
            "value": {"label": "Ask at the address desk"},
            "quote": "Can I change the address?",
        },
    ).json()
    client.post(base + f"/facts/{fact['id']}", headers=staff, json={"action": "confirm"})
    assert stage_of(client, staff, link["delivery_id"]) == "ready"
    client.post(
        base + "/replies",
        headers=staff,
        json={"text": "We'll check and come back.", "message_id": message["id"], "follow_up": True},
    )
    assert stage_of(client, staff, link["delivery_id"]) == "to_approve"
    client.post(
        base + "/replies",
        headers=staff,
        json={"text": "Done: the address is updated.", "message_id": message["id"]},
    )
    assert stage_of(client, staff, link["delivery_id"]) == "ready"
