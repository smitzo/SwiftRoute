def auth(token):
    return {"Authorization": f"Bearer {token}"}


def test_links_are_scoped_by_role(client):
    example = client.post("/api/examples").json()
    staff = auth(example["staff_token"])
    customer = auth(example["customer_links"][0]["token"])
    assert client.get("/api/operations", headers=staff).status_code == 200
    assert client.get("/api/customer", headers=customer).status_code == 200
    assert client.get("/api/operations", headers=customer).status_code == 401
    assert client.get("/api/customer", headers=staff).status_code == 401
    assert client.get("/api/operations").status_code == 401
    assert client.get("/api/customer", headers=auth("not-a-token")).status_code == 401
