from datetime import date, timedelta

from backend.app.services.accounts import office_today


def auth(token):
    return {"Authorization": f"Bearer {token}"}


def sign_up(client, email, name):
    response = client.post("/api/account/signup", json={"email": email, "name": name})
    assert response.status_code == 201, response.text
    return response.json()["token"]


def office(client, session_token, day=None):
    response = client.post("/api/account/office", json={"date": day}, headers=auth(session_token))
    assert response.status_code == 200, response.text
    return response.json()["token"]


NEW = {
    "customer_email": "Customer@Example.com",
    "customer_name": "Meera",
    "address": "12 Lake Road, Flat 4",
    "area": "Baner",
    "driver_email": "driver@example.com",
    "driver_name": "Ravi",
    "city": "Pune",
    "window_start": "14:00",
    "window_end": "15:00",
}


def test_sign_up_sign_in_and_sign_out_by_email(client):
    token = sign_up(client, " Asha@Example.com ", "Asha")
    me = client.get("/api/account", headers=auth(token)).json()
    assert (me["email"], me["name"]) == ("asha@example.com", "Asha")

    again = client.post("/api/account/signup", json={"email": "asha@example.com", "name": "A"})
    assert again.status_code == 409
    signed_in = client.post("/api/account/signin", json={"email": "ASHA@example.com"})
    assert signed_in.status_code == 200
    assert (
        client.post("/api/account/signin", json={"email": "nobody@example.com"}).status_code == 404
    )
    assert client.post("/api/account/signin", json={"email": "not-an-email"}).status_code == 422

    link = office(client, token)
    assert client.get("/api/operations/stops", headers=auth(link)).status_code == 200
    assert client.post("/api/account/signout", headers=auth(token)).status_code == 200
    assert client.get("/api/account", headers=auth(token)).status_code == 401
    # Signing out also closes the office links that session opened.
    assert client.get("/api/operations/stops", headers=auth(link)).status_code == 401


def test_new_delivery_reaches_driver_and_customer_by_email(client):
    dispatcher = sign_up(client, "office@example.com", "Dev")
    link = office(client, dispatcher)
    empty = client.get("/api/operations/stops", headers=auth(link)).json()
    assert empty["stops"] == [] and empty["driver"] is None
    assert empty["owner_email"] == "office@example.com"

    created = client.post("/api/operations/deliveries", json=NEW, headers=auth(link))
    assert created.status_code == 201, created.text
    delivery = created.json()
    assert delivery["reference"] == "SR-101"
    assert (delivery["accepted_start"], delivery["accepted_end"]) == (14 * 60, 15 * 60)
    assert delivery["driver"]["name"] == "Ravi"

    # The driver and customer had no accounts; signing up claims what was assigned to them,
    # and their own names replace the ones the dispatcher typed.
    driver = sign_up(client, "driver@example.com", "Ravi Kumar")
    routes = client.get("/api/account", headers=auth(driver)).json()["routes"]
    assert len(routes) == 1 and routes[0]["stops"] == 1 and routes[0]["office"] == "Dev"
    route = client.get("/api/driver", headers=auth(routes[0]["token"])).json()
    assert [s["reference"] for s in route["stops"]] == ["SR-101"]
    assert route["driver"]["name"] == "Ravi Kumar"

    customer = client.post("/api/account/signin", json={"email": "customer@example.com"}).json()
    mine = client.get("/api/account", headers=auth(customer["token"])).json()["deliveries"]
    assert [(d["reference"], d["driver"]) for d in mine] == [("SR-101", "Ravi Kumar")]
    page = client.get("/api/customer", headers=auth(mine[0]["token"])).json()
    assert page["address"] == "12 Lake Road, Flat 4"

    # A second delivery for the same driver joins the same route, next in line.
    second = client.post(
        "/api/operations/deliveries",
        json={
            **NEW,
            "customer_email": "office@example.com",
            "window_start": None,
            "window_end": None,
        },
        headers=auth(link),
    ).json()
    assert second["reference"] == "SR-102" and second["position"] == 1
    assert second["customer_name"] == "Dev"
    board = client.get("/api/operations/stops", headers=auth(link)).json()
    assert [d["reference"] for d in board["stops"]] == ["SR-101", "SR-102"]
    assert len(board["drivers"]) == 1
    assert board["drivers"][0]["email"] == "driver@example.com"


def test_schedule_for_a_later_day(client):
    dispatcher = sign_up(client, "office@example.com", "Dev")
    later = (office_today() + timedelta(days=3)).isoformat()
    link = office(client, dispatcher, later)
    assert (
        client.post("/api/operations/deliveries", json=NEW, headers=auth(link)).status_code == 201
    )
    # The same day opens the same office; today is a different one.
    same = office(client, dispatcher, later)
    assert len(client.get("/api/operations/stops", headers=auth(same)).json()["stops"]) == 1
    today = office(client, dispatcher)
    assert client.get("/api/operations/stops", headers=auth(today)).json()["stops"] == []

    me = client.get("/api/account", headers=auth(dispatcher)).json()
    assert [(o["date"], o["deliveries"]) for o in me["offices"]] == [
        (office_today().isoformat(), 0),
        (later, 1),
    ]
    customer = client.post("/api/account/signin", json={"email": "customer@example.com"}).json()
    mine = client.get("/api/account", headers=auth(customer["token"])).json()["deliveries"]
    assert mine[0]["date"] == later and mine[0]["late"] is False

    too_far = (date.fromisoformat(me["today"]) + timedelta(days=200)).isoformat()
    response = client.post("/api/account/office", json={"date": too_far}, headers=auth(dispatcher))
    assert response.status_code == 422


def test_delivery_rules(client):
    dispatcher = sign_up(client, "office@example.com", "Dev")
    link = office(client, dispatcher)
    post = lambda body: client.post("/api/operations/deliveries", json=body, headers=auth(link))  # noqa: E731

    outside = post({**NEW, "window_start": "18:30", "window_end": "19:30"})
    assert outside.status_code == 422 and "09:00–18:00" in outside.json()["detail"]
    unnamed = post({**NEW, "customer_email": "new@example.com", "customer_name": ""})
    assert unnamed.status_code == 422 and "customer's name" in unnamed.json()["detail"]
    assert post({**NEW, "window_end": None}).status_code == 422
    assert post({**NEW, "window_start": "25:00"}).status_code == 422
    # Nothing half-made was kept by the refused requests.
    assert client.post("/api/account/signin", json={"email": "new@example.com"}).status_code == 404

    late_shift = post(
        {
            **NEW,
            "shift_start": "12:00",
            "shift_end": "20:00",
            "window_start": "18:30",
            "window_end": "19:30",
        }
    )
    assert late_shift.status_code == 201
    # The driver now has a shift that day; a different shift in the form does not change it.
    kept = post(
        {
            **NEW,
            "shift_start": "08:00",
            "shift_end": "10:00",
            "window_start": "08:00",
            "window_end": "09:00",
        }
    )
    assert kept.status_code == 422 and "12:00–20:00" in kept.json()["detail"]


def test_demo_examples_and_accounts_stay_apart(client):
    example = client.post("/api/examples").json()
    staff = auth(example["staff_token"])
    refused = client.post("/api/operations/deliveries", json=NEW, headers=staff)
    assert refused.status_code == 403

    dispatcher = sign_up(client, "office@example.com", "Dev")
    link = auth(office(client, dispatcher))
    assert client.post("/api/operations/demo-replies", json={}, headers=link).status_code == 409
    assert (
        client.post("/api/operations/order", json={"action": "time"}, headers=link).status_code
        == 409
    )
    # An account session is not an office link, and offices do not see each other.
    assert client.get("/api/operations/stops", headers=auth(dispatcher)).status_code == 401
    other = sign_up(client, "other@example.com", "Ola")
    client.post("/api/operations/deliveries", json=NEW, headers=link)
    theirs = client.get("/api/operations/stops", headers=auth(office(client, other))).json()
    assert theirs["stops"] == []
