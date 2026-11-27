def test_customer_read_exposes_only_the_selected_delivery(client):
    example = client.post("/api/examples").json()
    token = example["customer_links"][0]["token"]
    response = client.get("/api/customer", headers={"Authorization": f"Bearer {token}"})
    body = response.json()
    assert body["reference"] == "SR-142"
    assert body["driver"]["shift_end"] == 1080
    assert body["confirmed_facts"] == []
    assert body["accepted_start"] == 600
    for secret in ("staff_token_hash", "customer_token", example["staff_token"], "SR-143"):
        assert secret not in response.text
