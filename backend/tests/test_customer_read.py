def test_customer_read_exposes_only_the_selected_delivery(client):
    example = client.post("/api/examples").json()
    token = example["customer_links"][0]["token"]
    response = client.get("/api/customer", headers={"Authorization": f"Bearer {token}"})
    body = response.json()
    assert body["reference"] == "SR-142"
    assert body["accepted_start"] == 600
    assert body["driver_note"] == ""
    assert body["progress"] == {"total": 8, "delivered": 0, "stop": 1, "ahead": 0}
    # Only what the customer page shows: no driver details, internal IDs or evidence.
    for internal in ("driver", "id", "confirmed_facts", "note_lines", "position", "planned_start"):
        assert internal not in body
    for secret in ("staff_token_hash", "customer_token", example["staff_token"], "SR-143"):
        assert secret not in response.text
