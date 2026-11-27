from fastapi.testclient import TestClient

from backend.app.main import create_app


def test_manual_order_survives_reload_and_explicit_sort_restores_time_order(client):
    example = client.post("/api/examples").json()
    headers = {"Authorization": "Bearer " + example["staff_token"]}
    first = example["customer_links"][0]["delivery_id"]
    response = client.post(
        "/api/operations/order", headers=headers, json={"action": "down", "delivery_id": first}
    )
    assert response.json()["stops"][1]["id"] == first
    with TestClient(create_app(client.app.state.settings)) as other:
        rows = other.get("/api/operations/stops", headers=headers).json()["stops"]
        assert rows[1]["id"] == first
    sorted_rows = client.post(
        "/api/operations/order", headers=headers, json={"action": "time"}
    ).json()["stops"]
    assert sorted_rows[0]["id"] == first
    assert sorted_rows[-1]["accepted_start"] is None


def test_customer_cannot_reorder_or_move_foreign_delivery(client):
    example = client.post("/api/examples").json()
    other = client.post("/api/examples").json()
    payload = {"action": "down", "delivery_id": other["customer_links"][0]["delivery_id"]}
    assert (
        client.post(
            "/api/operations/order",
            headers={"Authorization": "Bearer " + example["staff_token"]},
            json=payload,
        ).status_code
        == 404
    )
    assert (
        client.post(
            "/api/operations/order",
            headers={"Authorization": "Bearer " + example["customer_links"][0]["token"]},
            json=payload,
        ).status_code
        == 401
    )
