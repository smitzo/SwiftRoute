import pytest
from sqlalchemy import inspect
from sqlalchemy.exc import IntegrityError

from backend.app.db.models import Driver


def test_migrated_schema_has_domain_tables(client):
    tables = inspect(client.app.state.engine).get_table_names()
    assert {
        "runs",
        "drivers",
        "deliveries",
        "messages",
        "facts",
        "decisions",
        "case_events",
    } <= set(tables)


def test_orphan_driver_is_rejected(client):
    with pytest.raises(IntegrityError), client.app.state.sessions.begin() as session:
        session.add(
            Driver(run_id="missing", name="Fictional", city="Pune", shift_start=540, shift_end=1080)
        )
