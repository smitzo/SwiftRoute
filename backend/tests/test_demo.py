from sqlalchemy import select

from backend.app.db.models import Delivery, Driver, Run


def test_each_example_has_fresh_links_and_persisted_route(client):
    first = client.post("/api/examples").json()
    second = client.post("/api/examples").json()
    assert first["run_id"] != second["run_id"]
    assert first["staff_token"] != second["staff_token"]
    # Three cities: Pune (8 stops), Mumbai (5) and Bengaluru (5), one driver each.
    assert len(first["customer_links"]) == 18
    assert [d["city"] for d in first["drivers"]] == ["Pune", "Mumbai", "Bengaluru"]
    with client.app.state.sessions() as session:
        assert (
            len(session.scalars(select(Delivery).where(Delivery.run_id == first["run_id"])).all())
            == 18
        )
        driver = session.scalar(select(Driver).where(Driver.access_token == first["driver_token"]))
        assert driver.city == "Pune" and driver.shift_end == 1080
        run = session.get(Run, first["run_id"])
        assert first["staff_token"] != run.staff_token_hash
