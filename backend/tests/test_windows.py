def test_offered_window_choice_is_pending_and_out_of_shift_is_rejected(client):
    example = client.post("/api/examples").json()
    link = example["customer_links"][0]
    staff = {"Authorization": "Bearer " + example["staff_token"]}
    customer = {"Authorization": "Bearer " + link["token"]}
    path = f"/api/operations/deliveries/{link['delivery_id']}/clarification"
    offered = client.post(path, headers=staff).json()
    assert all(w["end_minute"] <= 1080 for w in offered["offered_windows"])
    bad = client.post(
        "/api/customer/window", headers=customer, json={"start_minute": 1080, "end_minute": 1140}
    )
    assert bad.status_code == 422
    chosen = client.post(
        "/api/customer/window", headers=customer, json={"start_minute": 1020, "end_minute": 1080}
    ).json()
    assert chosen["window_requests"][0]["state"] == "pending"
    assert chosen["accepted_start"] == 600
    repeated = client.post(
        "/api/customer/window", headers=customer, json={"start_minute": 1020, "end_minute": 1080}
    ).json()
    assert len(repeated["window_requests"]) == 1
