def setup(client, text):
    day = client.post("/api/examples").json()
    staff = {"Authorization": "Bearer " + day["staff_token"]}
    link = day["customer_links"][0]
    base = f"/api/operations/deliveries/{link['delivery_id']}"
    message = client.post(
        "/api/customer/messages",
        headers={"Authorization": "Bearer " + link["token"]},
        json={"submission_id": "instructions-01", "text": text},
    ).json()
    return base, staff, message


def propose(client, base, staff, message, label, quote):
    return client.post(
        base + "/manual-facts",
        headers=staff,
        json={
            "message_id": message["id"],
            "kind": "entrance",
            "value": {"label": label},
            "quote": quote,
        },
    ).json()


def test_independent_instructions_of_one_kind_both_reach_the_driver(client):
    text = "Use the east gate. The doorbell is broken, knock instead."
    base, staff, message = setup(client, text)
    gate = propose(client, base, staff, message, "Use the east gate", "Use the east gate")
    bell = propose(
        client, base, staff, message, "Doorbell broken, knock", "The doorbell is broken, knock"
    )
    for fact in (gate, bell):
        url = base + f"/facts/{fact['id']}"
        response = client.post(url, headers=staff, json={"action": "confirm"})
        assert response.status_code == 200
    delivery = client.get(base + "/case", headers=staff).json()["delivery"]
    assert [line["text"] for line in delivery["note_lines"]] == [
        "Use the east gate",
        "Doorbell broken, knock",
    ]
