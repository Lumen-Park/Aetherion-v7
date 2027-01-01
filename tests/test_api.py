"""Checks the API the dashboard talks to. No Redis or Ollama needed."""

import pytest
import redis
from fastapi.testclient import TestClient

from api import main
from api.middleware.rate_limit import RateLimiter


@pytest.fixture
def client(monkeypatch, tmp_path):
    from api.routers import agent_catalog, compliance, council

    monkeypatch.setenv("AETHERION_REQUIRE_AUTH", "false")
    monkeypatch.setenv(
        "AETHERION_CONVERSATIONS_DB", str(tmp_path / "chat.sqlite3")
    )
    for router in (agent_catalog, compliance, council):
        monkeypatch.setattr(
            router.workspace_manager, "base_dir", str(tmp_path)
        )
    with TestClient(main.app) as test_client:
        yield test_client


@pytest.mark.parametrize("path", ["/api/agents", "/api/agents/"])
def test_agents_are_listed(client, path):
    assert len(client.get(path).json()["agents"]) == 74


def test_local_login_works_without_a_key(client):
    assert client.get("/api/auth/providers").json()["auth_required"] is False
    data = client.post("/api/auth/login", json={}).json()
    headers = {"Authorization": f"Bearer {data['access_token']}"}
    assert client.get("/api/conversations", headers=headers).is_success


def test_login_needs_a_key_when_auth_is_on(client, monkeypatch):
    monkeypatch.setenv("AETHERION_REQUIRE_AUTH", "true")
    assert client.post("/api/auth/login", json={}).status_code == 400
    bad = client.post("/api/auth/login", json={"api_key": "nope"})
    assert bad.status_code == 401
    local = client.get(
        "/api/conversations", headers={"Authorization": "Bearer local"}
    )
    assert local.status_code == 401


def test_refuses_to_start_with_a_weak_jwt_secret(monkeypatch):
    monkeypatch.setenv("AETHERION_REQUIRE_AUTH", "true")
    monkeypatch.setenv("AETHERION_JWT_SECRET", "change-me-in-production")
    with pytest.raises(RuntimeError, match="JWT_SECRET"):
        with TestClient(main.app):
            pass


def test_council_page_endpoints(client):
    assert set(client.get("/api/council/stats").json()) == {
        "total",
        "approval_rate",
        "avg_score",
    }
    assert len(client.get("/api/council/judges").json()["judges"]) == 7


def test_constitution_editor(client):
    default = client.get("/api/constitution/defaults").json()["constitution"]
    default["thresholds"]["approved"] = 8.0
    assert client.put("/api/constitution/team", json=default).is_success
    saved = client.get("/api/constitution/team").json()["constitution"]
    assert saved["thresholds"]["approved"] == 8.0
    audit = client.get("/api/constitution/team/audit").json()["audit"]
    assert len(audit) == 1


def test_agent_catalog_saves(client):
    body = {"agents": {"PhysicistAgent": False, "ChemistAgent": True}}
    assert client.put("/api/agent-catalog/team", json=body).is_success
    agents = client.get("/api/agent-catalog/team").json()["agents"]
    assert {a["name"]: a["enabled"] for a in agents} == body["agents"]


def test_workspace_id_cannot_escape_the_folder(client, tmp_path):
    (tmp_path.parent / "keep.txt").write_text("still here")
    for method, path in [
        ("DELETE", "/api/compliance/delete/%2e%2e"),
        ("GET", "/api/compliance/export/%2e%2e"),
        ("GET", "/api/constitution/%2e%2e"),
        ("GET", "/api/agent-catalog/a.b"),
    ]:
        assert client.request(method, path).status_code == 400, path
    assert (tmp_path.parent / "keep.txt").exists()


def test_tasks_explain_missing_redis(client, monkeypatch):
    from api.routers import tasks

    offline = redis.from_url("redis://127.0.0.1:9", socket_connect_timeout=1)
    monkeypatch.setattr(tasks, "redis_client", offline)
    response = client.post("/api/tasks/pipeline", json={"goal": "x"})
    assert response.status_code == 503
    assert "Redis" in response.json()["detail"]


def test_unknown_task_mode_is_rejected(client):
    body = {"goal": "x", "mode": "banana"}
    assert client.post("/api/tasks/pipeline", json=body).status_code == 422


def test_dashboard_routes(client, monkeypatch, tmp_path):
    (tmp_path / "index.html").write_text("<p>app</p>")
    (tmp_path.parent / "secret.txt").write_text("secret")
    monkeypatch.setattr(main, "DASHBOARD", tmp_path)
    assert "app" in client.get("/workspace").text
    assert "secret" not in client.get("/%2e%2e/secret.txt").text
    assert client.get("/api/nope").status_code == 404
    assert client.get("/assets/old.js").status_code == 404


def test_rate_limit_returns_429(monkeypatch):
    monkeypatch.delenv("AETHERION_TEST_MODE")
    monkeypatch.setattr(RateLimiter, "_connect", lambda self: None)
    client = TestClient(RateLimiter(main.app, requests_per_minute=2))
    codes = [client.get("/api/auth/providers").status_code for _ in range(3)]
    assert codes == [200, 200, 429]
    assert client.get("/health/live").status_code == 200
