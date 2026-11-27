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


def test_long_instruction_reaches_the_driver_in_full(client):
    quote = "The security guard at the main gate may receive it"
    text = quote + " but only if I am absent."
    base, staff, message = setup(client, text)
    label = (
        "The security guard at the main gate of Sunrise Apartments, Tower B, may receive the "
        "parcel on the customer's behalf and keep it at the security cabin until the evening, "
        "and the driver should call the customer from the gate first, only if the customer is "
        "absent"
    )
    assert len(label) > 240
    fact = client.post(
        base + "/manual-facts",
        headers=staff,
        json={
            "message_id": message["id"],
            "kind": "receiver",
            "value": {"label": label, "receiver": "Security guard", "condition": "if absent"},
            "quote": text,
        },
    ).json()
    response = client.post(base + f"/facts/{fact['id']}", headers=staff, json={"action": "confirm"})
    assert response.status_code == 200, response.json()
    lines = [line["text"] for line in response.json()["delivery"]["note_lines"]]
    assert lines == [label]
    assert lines[0].endswith("only if the customer is absent")


def test_oversized_staff_line_is_rejected_not_cut(client):
    base, staff, _ = setup(client, "thanks")
    response = client.post(base + "/note-lines", headers=staff, json={"text": "x" * 241})
    assert response.status_code == 422
