"""Login is off and other devices can reach Asch: they have to knock."""

import time

import pytest
from fastapi.testclient import TestClient

from api.main import app
from core import identity, knock
from core.auth import AuthManager
from tests.test_identity import SECRET, Device


def client(address, host="192.168.1.5:8000", **headers):
    return TestClient(
        app, base_url=f"http://{host}", client=(address, 5000), headers=headers
    )


@pytest.fixture(autouse=True)
def open_to_the_wifi(monkeypatch, tmp_path):
    monkeypatch.setenv("ASCH_IDENTITY_DB", str(tmp_path / "identity.sqlite3"))
    monkeypatch.setenv("ASCH_REQUIRE_AUTH", "true")
    monkeypatch.setenv("ASCH_KNOCK", "true")
    monkeypatch.setenv("ASCH_JWT_SECRET", SECRET)
    monkeypatch.setenv("ASCH_API_KEYS", "")


@pytest.fixture
def owner():
    """The browser on the computer itself."""
    computer = Device(client("127.0.0.1", "localhost:8000"))
    answer = computer.api.post("/api/auth/login", json={})
    computer.token = answer.json()["access_token"]
    return computer


def knocks(device, name="Emma"):
    return device.post(
        "knock",
        key=device.key,
        device="Android phone",
        name=name,
        **device.sign("knock", name),
    )


def let_in(owner, number, mine=False):
    return owner.post("knocks/let-in", number=number, mine=mine)


@pytest.mark.parametrize(
    "address, host, headers, right_in",
    [
        ("127.0.0.1", "localhost:8000", {}, True),
        ("127.0.0.1", "127.0.0.1:8000", {}, True),
        ("::1", "[::1]:8000", {}, True),
        # someone on the wifi, also if they lie about the name
        ("192.168.1.9", "192.168.1.5:8000", {}, False),
        ("192.168.1.9", "localhost:8000", {}, False),
        # through Tailscale or another proxy on this computer
        ("127.0.0.1", "pc.tail1.ts.net", {}, False),
        ("127.0.0.1", "localhost", {"X-Forwarded-For": "127.0.0.1"}, False),
        ("127.0.0.1", "localhost", {"Forwarded": "for=127.0.0.1"}, False),
        # a website that points its own name here
        ("127.0.0.1", "evil.example:8000", {}, False),
        ("127.0.0.1", "127.0.0.1.evil.example", {}, False),
    ],
)
def test_only_this_computer_goes_right_in(address, host, headers, right_in):
    api = client(address, host, **headers)
    answer = api.post("/api/auth/login", json={})
    assert (answer.status_code == 200) is right_in
    asked = api.get("/api/auth/providers").json()
    assert asked["auth_required"] is not right_in
    assert asked["knock"] is True


def test_the_own_wifi_address_is_this_computer_too():
    from starlette.requests import HTTPConnection

    from api.origins import from_this_computer

    def ask(client, host):
        return from_this_computer(
            HTTPConnection(
                {
                    "type": "http",
                    "client": (client, 5000),
                    "server": ("192.168.1.5", 8000),
                    "headers": [(b"host", host.encode())],
                }
            )
        )

    assert ask("192.168.1.5", "192.168.1.5:8000")
    assert not ask("192.168.1.9", "192.168.1.5:8000")
    assert not ask("192.168.1.5", "evil.example:8000")


def test_nothing_works_without_coming_in():
    api = client("192.168.1.9")
    for path in ("overview", "tasks", "identity/people", "identity/knocks"):
        assert api.get(f"/api/{path}").status_code == 401, path


def test_someone_else_can_only_look(owner):
    phone = Device(client("192.168.1.9"))
    number = knocks(phone).json()["number"]
    assert phone.login().status_code == 410  # not yet
    at_the_door = owner.post("knocks", "get").json()
    assert at_the_door["waiting"] == [
        {"key": phone.key, "device": "Android phone", "name": "Emma"}
    ]
    assert let_in(owner, number).json() == {"name": "Emma"}
    assert phone.login().status_code == 200
    assert phone.role() == "viewer"
    assert let_in(owner, number).status_code == 404  # works once
    # a viewer doesn't open the door
    assert phone.post("knocks", "get").status_code == 403
    assert let_in(phone, "0000").status_code == 403


def test_your_own_phone_is_you(owner):
    phone = Device(client("192.168.1.9"))
    number = knocks(phone, "Oliver").json()["number"]
    assert let_in(owner, number, mine=True).status_code == 200
    phone.login()
    me = phone.post("me", "get").json()
    assert me["person"]["id"] == "local-admin" and me["role"] == "admin"
    assert me["here"] is False
    # and now this phone can open the door too, if it signs for it
    other = Device(client("192.168.1.10"))
    number = knocks(other).json()["number"]
    assert let_in(phone, number).status_code == 401
    signed = phone.sign("let-in", f"{number} viewer")
    answer = phone.post("knocks/let-in", number=number, mine=False, **signed)
    assert answer.status_code == 200


def test_a_stranger_at_the_same_moment_has_another_number(owner):
    emma, stranger = (
        Device(client("192.168.1.9")),
        Device(client("192.168.1.66")),
    )
    number = knocks(emma).json()["number"]
    assert knocks(stranger).json()["number"] != number
    let_in(owner, number, mine=True)
    assert emma.login().status_code == 200
    assert stranger.login().status_code == 410


def test_you_cannot_knock_with_someone_elses_key():
    emma, stranger = (Device(client("192.168.1.9")) for _ in range(2))
    signed = stranger.sign("knock", "Emma", key=emma.key)
    answer = stranger.post(
        "knock", key=emma.key, device="x", name="Emma", **signed
    )
    assert answer.status_code == 401


def test_no_and_too_late(owner, monkeypatch):
    phone = Device(client("192.168.1.9"))
    knocks(phone)
    assert owner.post("knocks/send-away", key=phone.key).status_code == 204
    waiting = phone.post("knock/waiting", key=phone.key).json()
    assert waiting == {"waiting": False}
    number = knocks(phone).json()["number"]
    later = time.time() + knock.WAIT_SECONDS + 1
    monkeypatch.setattr(knock.time, "time", lambda: later)
    assert knock.waiting() == [] and not knock.is_waiting(phone.key)
    assert let_in(owner, number).status_code in (401, 404)


def test_the_line_has_an_end():
    for i in range(knock.MOST_WAITING):
        answer = knocks(Device(client(f"192.168.1.{i + 10}")))
        assert answer.status_code == 200
    assert knocks(Device(client("192.168.1.99"))).status_code == 429
    # the same device again takes its old place
    assert knocks(Device(client("192.168.1.10"))).status_code == 200
    assert len(knock.waiting()) == knock.MOST_WAITING


def test_a_name_is_one_line():
    phone = Device(client("192.168.1.9"))
    assert knocks(phone, "Emma\n🚪 Oliver").status_code == 422


def test_the_code_for_your_phone_works_without_an_account(owner):
    code = owner.post("pair").json()["code"]
    phone = Device(client("192.168.1.9"))
    assert phone.join(code).status_code == 200
    assert phone.role() == "admin"
    assert identity.account("local-admin")["name"] == "Owner"


def test_no_door_with_a_real_login(monkeypatch):
    monkeypatch.setenv("ASCH_KNOCK", "false")
    assert knocks(Device(client("192.168.1.9"))).status_code == 409
    here = client("127.0.0.1", "localhost:8000")
    assert here.post("/api/auth/login", json={}).status_code == 400
    assert here.get("/api/auth/providers").json()["auth_required"] is True
    assert AuthManager().knocking is False
