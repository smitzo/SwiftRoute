def test_paste_preserves_source_and_unknown_original_time(client):
    example = client.post("/api/examples").json()
    delivery = example["customer_links"][0]
    headers = {"Authorization": "Bearer " + example["staff_token"]}
    path = f"/api/operations/deliveries/{delivery['delivery_id']}/messages"
    reply = client.post(
        path,
        headers=headers,
        json={
            "submission_id": "paste-message-01",
            "text": "kal shaam ko aana",
            "source": "whatsapp",
        },
    )
    assert reply.status_code == 201
    assert reply.json()["source"] == "whatsapp"
    assert reply.json()["original_sent_at"] is None
    case = client.get(path.replace("/messages", "/case"), headers=headers).json()
    assert case["messages"][0]["text"] == "kal shaam ko aana"
    other = client.post("/api/examples").json()
    foreign = {"Authorization": "Bearer " + other["staff_token"]}
    assert client.get(path.replace("/messages", "/case"), headers=foreign).status_code == 404
    assert (
        client.post(
            path,
            headers={"Authorization": "Bearer " + delivery["token"]},
            json={"submission_id": "paste-message-02", "text": "test"},
        ).status_code
        == 401
    )
