from fastapi.testclient import TestClient

from backend.app.core.config import Settings
from backend.app.main import create_app


def test_health_does_not_expose_credentials():
    settings = Settings(database_url="sqlite://", openai_api_key="test-secret", openai_model="test")
    with TestClient(create_app(settings)) as c:
        response = c.get("/health")
    assert response.status_code == 200
    assert response.json()["ai_configured"] is True
    assert "test-secret" not in response.text
    assert "test-secret" not in repr(Settings(openai_api_key="test-secret"))


def test_health_reports_manual_mode_without_configuration():
    with TestClient(create_app(Settings(database_url="sqlite://"))) as c:
        assert c.get("/health").json()["ai_configured"] is False
