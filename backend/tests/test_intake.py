def test_reply_retries_do_not_duplicate_or_change_status(client):
    example = client.post("/api/examples").json()
    headers = {"Authorization": "Bearer " + example["customer_links"][0]["token"]}
    payload = {"submission_id": "retry-safe-123", "text": "  reception can receive if absent  "}
    first = client.post("/api/customer/messages", headers=headers, json=payload)
    second = client.post("/api/customer/messages", headers=headers, json=payload)
    assert first.status_code == 201
    assert second.status_code == 200
    assert first.json()["id"] == second.json()["id"]
    messages = client.get("/api/customer/messages", headers=headers).json()
    assert len(messages) == 1
    assert messages[0]["text"] == payload["text"]
    assert client.get("/api/customer", headers=headers).json()["status"] == "out_for_delivery"
    payload["text"] = "different content"
    assert client.post("/api/customer/messages", headers=headers, json=payload).status_code == 409


def test_blank_and_oversized_replies_are_rejected(client):
    example = client.post("/api/examples").json()
    headers = {"Authorization": "Bearer " + example["customer_links"][0]["token"]}
    for text in ("   ", "x" * 10001):
        response = client.post(
            "/api/customer/messages",
            headers=headers,
            json={"submission_id": "invalid-reply", "text": text},
        )
        assert response.status_code == 422
