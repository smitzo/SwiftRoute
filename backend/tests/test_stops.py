def test_stop_list_keeps_the_planned_order_and_flags_new_replies(client):
    example = client.post("/api/examples").json()
    staff = {"Authorization": "Bearer " + example["staff_token"]}
    first = client.get("/api/operations/stops", headers=staff).json()
    pune = [d for d in first["stops"] if d["driver"]["city"] == "Pune"]
    assert [d["reference"] for d in pune] == [f"SR-{n}" for n in range(142, 150)]
    assert first["stops"][: len(pune)] == pune
    assert pune[-1]["accepted_start"] is None
    link = example["customer_links"][0]
    client.post(
        "/api/customer/messages",
        headers={"Authorization": "Bearer " + link["token"]},
        json={"submission_id": "late-stop-message", "text": "after six please"},
    )
    second = client.get("/api/operations/stops", headers=staff).json()
    assert second["stops"][0]["id"] == first["stops"][0]["id"]
    assert second["stops"][0]["pending"] is True
    assert second["stops"][0]["accepted_start"] == 600
    assert "customer_token" not in str(second)
