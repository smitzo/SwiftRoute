from sqlalchemy import event, select
from test_review_regressions import example_context

from backend.app.db.models import Delivery, Message, TeamReply, WindowRequest
from backend.app.services.notes import DeliveryRecords, stage
from backend.app.services.presenters import delivery_view


def busy_day(client):
    """A demo day with every kind of record the board reads, across several stages."""
    day, _, staff = example_context(client)
    client.post("/api/operations/demo-replies", headers=staff, json={})
    links = {link["reference"]: link for link in day["customer_links"]}
    base = "/api/operations/deliveries/"
    with client.app.state.sessions() as session:
        messages = {
            m.delivery_id: m
            for m in session.scalars(
                select(Message).join(Delivery).where(Delivery.run_id == day["run_id"])
            )
        }
    # SR-144: a confirmed instruction and a proposed one.
    sr144 = links["SR-144"]["delivery_id"]
    for quote in ("leave it with the guard at gate 2", "he can't sign for it"):
        response = client.post(
            base + sr144 + "/manual-facts",
            headers=staff,
            json={
                "message_id": messages[sr144].id,
                "kind": "entrance",
                "value": {"label": quote},
                "quote": quote,
            },
        )
        assert response.status_code in (200, 201), response.text
        fact = response.json()
    client.post(base + sr144 + f"/facts/{fact['id']}", headers=staff, json={"action": "confirm"})
    # SR-147: a line staff wrote themselves; SR-143: delivered.
    client.post(
        base + links["SR-147"]["delivery_id"] + "/note-lines",
        headers=staff,
        json={"text": "Knock, do not ring"},
    )
    client.post(
        base + links["SR-143"]["delivery_id"] + "/complete",
        headers=staff,
        json={"evidence": "Driver confirmed by phone"},
    )
    with client.app.state.sessions() as session:
        # SR-142: times offered and one chosen; SR-148: a holding reply.
        sr142 = session.get(Delivery, links["SR-142"]["delivery_id"])
        sr142.offered_windows = [{"start_minute": 840, "end_minute": 900}]
        session.add(WindowRequest(delivery_id=sr142.id, start_minute=840, end_minute=900))
        sr148 = links["SR-148"]["delivery_id"]
        session.add(
            TeamReply(
                delivery_id=sr148,
                message_id=messages[sr148].id,
                text="We'll check",
                origin="staff",
                follow_up=True,
            )
        )
        session.commit()
    return day, staff


def test_board_matches_loading_each_delivery_alone(client):
    day, staff = busy_day(client)
    with client.app.state.sessions() as session:
        deliveries = session.scalars(select(Delivery).where(Delivery.run_id == day["run_id"])).all()
        records = DeliveryRecords(session, [d.id for d in deliveries])
        stages = set()
        for d in deliveries:
            alone = stage(session, d)
            assert stage(session, d, records) == alone, d.reference
            assert delivery_view(session, d, records) == delivery_view(session, d), d.reference
            stages.add(alone)
    assert stages >= {"delivered", "no_reply", "to_approve"}


def test_board_query_count_does_not_grow_with_deliveries(client):
    day, staff = busy_day(client)
    queries = []
    engine = client.app.state.engine
    count = lambda *args, **kwargs: queries.append(1)  # noqa: E731
    event.listen(engine, "before_cursor_execute", count)
    try:
        board = client.get("/api/operations/stops", headers=staff).json()
    finally:
        event.remove(engine, "before_cursor_execute", count)
    assert len(board["stops"]) + len(board["completed"]) == 18
    assert len(queries) <= 15, len(queries)
