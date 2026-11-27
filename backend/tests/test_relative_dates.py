def test_tomorrow_never_becomes_todays_window(client):
    day = client.post("/api/examples").json()
    staff = {"Authorization": "Bearer " + day["staff_token"]}
    link = day["customer_links"][0]
    base = f"/api/operations/deliveries/{link['delivery_id']}"
    text = "deliver tomorrow between 2pm and 3pm"
    message = client.post(
        base + "/messages",
        headers=staff,
        json={"submission_id": "relative-0001", "text": text, "source": "whatsapp"},
    ).json()
    fact = client.post(
        base + "/manual-facts",
        headers=staff,
        json={
            "message_id": message["id"],
            "kind": "delivery_window",
            "value": {"label": "Deliver 14:00-15:00", "start_minute": 840, "end_minute": 900},
            "quote": text,
        },
    ).json()
    assert {"missing_original_time", "unresolved_date"} <= set(fact["flags"])
    client.post(
        base + f"/messages/{message['id']}/original-time",
        headers=staff,
        json={"original_sent_at": "2026-11-27T09:00:00+05:30"},
    )
    response = client.post(base + f"/facts/{fact['id']}", headers=staff, json={"action": "confirm"})
    assert response.status_code == 422
    case = client.get(base + "/case", headers=staff).json()
    assert case["delivery"]["accepted_start"] == 600  # unchanged
    refreshed = next(f for f in case["facts"] if f["id"] == fact["id"])
    assert "unresolved_date" in refreshed["flags"]
    assert "missing_original_time" not in refreshed["flags"]


def test_today_from_the_customer_link_is_the_delivery_day(client):
    day = client.post("/api/examples").json()
    staff = {"Authorization": "Bearer " + day["staff_token"]}
    link = day["customer_links"][0]
    base = f"/api/operations/deliveries/{link['delivery_id']}"
    text = "today between 2pm and 3pm please"
    message = client.post(
        "/api/customer/messages",
        headers={"Authorization": "Bearer " + link["token"]},
        json={"submission_id": "relative-0002", "text": text},
    ).json()
    fact = client.post(
        base + "/manual-facts",
        headers=staff,
        json={
            "message_id": message["id"],
            "kind": "delivery_window",
            "value": {"label": "Deliver 14:00-15:00", "start_minute": 840, "end_minute": 900},
            "quote": text,
        },
    ).json()
    assert "unresolved_date" not in fact["flags"]
