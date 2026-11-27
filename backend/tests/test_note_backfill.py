import importlib.util
from pathlib import Path

from sqlalchemy import delete, select

from backend.app.db.models import NoteLine

MIGRATION = (
    Path(__file__).resolve().parents[1] / "migrations" / "versions" / "0013_backfill_note_lines.py"
)


def load_backfill():
    spec = importlib.util.spec_from_file_location("backfill_0013", MIGRATION)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module.backfill


def test_confirmed_facts_without_lines_get_them_back(client):
    day = client.post("/api/examples").json()
    staff = {"Authorization": "Bearer " + day["staff_token"]}
    link = day["customer_links"][0]
    base = f"/api/operations/deliveries/{link['delivery_id']}"
    message = client.post(
        "/api/customer/messages",
        headers={"Authorization": "Bearer " + link["token"]},
        json={"submission_id": "backfill-0001", "text": "Use the east gate please"},
    ).json()
    fact = client.post(
        base + "/manual-facts",
        headers=staff,
        json={
            "message_id": message["id"],
            "kind": "entrance",
            "value": {"label": "Use the east gate"},
            "quote": "Use the east gate",
        },
    ).json()
    client.post(base + f"/facts/{fact['id']}", headers=staff, json={"action": "confirm"})
    engine = client.app.state.engine
    with engine.begin() as connection:  # simulate a database from before note lines existed
        connection.execute(delete(NoteLine))
    assert client.get(base + "/case", headers=staff).json()["delivery"]["driver_note"] == ""
    backfill = load_backfill()
    with engine.begin() as connection:
        assert backfill(connection) == 1
        assert backfill(connection) == 0  # running again adds nothing
    with client.app.state.sessions() as session:
        assert [line.text for line in session.scalars(select(NoteLine))] == ["Use the east gate"]
    assert client.get(base + "/case", headers=staff).json()["delivery"]["driver_note"] == (
        "Use the east gate"
    )
