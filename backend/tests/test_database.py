import pytest
from sqlalchemy import text

from backend.app.db.session import make_engine, make_sessions, migrate


def test_migrations_and_transaction_rollback(tmp_path):
    engine = make_engine(f"sqlite:///{tmp_path / 'nested' / 'db.sqlite'}")
    migrate(engine)
    with engine.begin() as connection:
        assert connection.execute(text("PRAGMA foreign_keys")).scalar() == 1
        connection.execute(text("CREATE TABLE test_rows (value INTEGER NOT NULL)"))
    sessions = make_sessions(engine)
    with pytest.raises(RuntimeError), sessions.begin() as session:
        session.execute(text("INSERT INTO test_rows VALUES (3)"))
        raise RuntimeError("rollback")
    with sessions() as session:
        assert session.execute(text("SELECT COUNT(*) FROM test_rows")).scalar() == 0
    engine.dispose()
