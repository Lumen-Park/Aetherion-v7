"""Other websites in your browser must not be able to use the API."""

import pytest
from fastapi.testclient import TestClient
from starlette.requests import HTTPConnection
from starlette.websockets import WebSocketDisconnect

from api.main import app
from api.origins import allowed

LIVE = "/api/ws/deliberation"


@pytest.mark.parametrize(
    "host, origin, ok",
    [
        ("localhost:8000", None, True),  # curl, scripts
        ("localhost:8000", "http://localhost:5173", True),  # npm run dev
        ("127.0.0.1:8000", "http://127.0.0.1:8000", True),
        ("192.168.1.5:8000", "http://192.168.1.5:8000", True),  # phone
        ("[::1]:8000", "http://[::1]:8000", True),
        ("ai.example.com", "https://ai.example.com", True),
        ("ai.example.com", "https://ai.example.com:443", True),
        ("localhost:8000", "https://evil.example", False),
        ("localhost:8000", "http://localhost:8000.evil.example", False),
        ("localhost:8000", "http://localhost:9999", False),
        ("localhost:8000", "http://localhost:8000@evil.example", False),
        ("localhost:8000", "null", False),  # sandboxed iframes, local files
        ("localhost:8000", "file://localhost:8000", False),
        ("localhost:8000", "", False),
        ("localhost:8000", "http://[", False),
    ],
)
def test_which_origins_are_allowed(host, origin, ok):
    headers = [(b"host", host.encode())]
    if origin is not None:
        headers.append((b"origin", origin.encode()))
    connection = HTTPConnection({"type": "http", "headers": headers})
    assert allowed(connection) is ok


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setenv("ASCH_REQUIRE_AUTH", "false")
    return TestClient(app)


def test_other_websites_cant_open_the_live_votes(client):
    evil = {"Origin": "https://evil.example"}
    with pytest.raises(WebSocketDisconnect) as closed:
        with client.websocket_connect(LIVE, headers=evil):
            pass
    assert closed.value.code == 1008
    with client.websocket_connect(
        LIVE, headers={"Origin": "http://testserver"}
    ):
        pass


def test_other_websites_cant_change_anything(client):
    url = "/api/tasks/override/1?reason=x&decision=approve"
    evil = {"Origin": "https://evil.example"}
    assert client.post(url, headers=evil).status_code == 403
    assert client.get("/health/live", headers=evil).status_code == 200
    login = client.post(
        "/api/auth/login", json={}, headers={"Origin": "http://testserver"}
    )
    assert login.status_code == 200
