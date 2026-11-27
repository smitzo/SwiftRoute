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
