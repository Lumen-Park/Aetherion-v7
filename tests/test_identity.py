"""Accounts with a key on every device, and people who try to break in."""

import hashlib
import time

import pytest
from cryptography.hazmat.primitives.asymmetric.ed25519 import (
    Ed25519PrivateKey,
)
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat
from fastapi.testclient import TestClient

from api.main import app
from core import identity
from core.auth import AuthManager

SECRET = "s" * 48


class Device:
    """What the website and the phone app do."""

    def __init__(self, api, seed=None):
        self.api = api
        self.secret = (
            Ed25519PrivateKey.from_private_bytes(seed)
            if seed
            else Ed25519PrivateKey.generate()
        )
        self.key = identity.encode(
            self.secret.public_key().public_bytes(
                Encoding.Raw, PublicFormat.Raw
            )
        )
        self.token = ""

    def sign(self, purpose, extra="", key=None, question=None, server=None):
        asked = self.api.post("/api/identity/question").json()
        question = question or asked["question"]
        text = identity.message(
            purpose,
            server or asked["server"],
            question,
            key or self.key,
            extra,
        )
        return {
            "question": question,
            "signature": identity.encode(self.secret.sign(text)),
        }

    def post(self, path, method="post", **body):
        headers = {"Authorization": f"Bearer {self.token}"}
        if method in ("get", "delete"):
            return getattr(self.api, method)(
                f"/api/identity/{path}", headers=headers
            )
        answer = getattr(self.api, method)(
            f"/api/identity/{path}", json=body, headers=headers
        )
        if answer.status_code == 200 and "access_token" in answer.json():
            self.token = answer.json()["access_token"]
        return answer

    def login(self, **signed):
        signed = signed or self.sign("login")
        return self.post("login", key=self.key, **signed)

    def join(self, code, name="", recovery=""):
        return self.post(
            "join",
            code=code,
            key=self.key,
            device="Phone",
            name=name,
            recovery=recovery,
            **self.sign("join", recovery),
        )

    def invite(self, role="viewer"):
        made = self.post("invites", role=role, **self.sign("invite", role))
        return made.json()["code"]

    def pair(self):
        return self.post("pair", **self.sign("pair")).json()["code"]

    def role(self):
        answer = self.api.get(
            "/api/identity/me",
            headers={"Authorization": f"Bearer {self.token}"},
        )
        return answer.json()["role"] if answer.status_code == 200 else None


@pytest.fixture
def api(monkeypatch, tmp_path):
    monkeypatch.setenv("ASCH_IDENTITY_DB", str(tmp_path / "identity.sqlite3"))
    monkeypatch.setenv("ASCH_REQUIRE_AUTH", "true")
    monkeypatch.setenv("ASCH_JWT_SECRET", SECRET)
    monkeypatch.setenv("ASCH_API_KEYS", "boss-key:admin")
    monkeypatch.setenv(
        "ASCH_OWNER_KEYS", hashlib.sha256(b"boss-key").hexdigest()
    )
    with TestClient(app) as client:
        yield client


@pytest.fixture
def boss(api):
    """The owner signs in with the access key once, then with the laptop."""
    laptop, paper = Device(api), Device(api)
    answer = api.post("/api/auth/login", json={"api_key": "boss-key"})
    laptop.token = answer.json()["access_token"]
    answer = laptop.post(
        "devices",
        key=laptop.key,
        device="Laptop",
        name="Oliver",
        recovery=paper.key,
        **laptop.sign("join", paper.key),
    )
    assert answer.status_code == 200, answer.text
    laptop.paper = paper
    return laptop


@pytest.fixture
def friend(api, boss):
    phone, phone.paper = (d := Device(api)), Device(api)
    answer = d.join(boss.invite(), "Emma", d.paper.key)
    assert answer.status_code == 200, answer.text
    return d


def test_a_device_signs_in_without_the_access_key(api, boss):
    boss.token = ""
    assert boss.login().json()["role"] == "admin"
    me = boss.post("me", "get").json()
    assert me["person"]["id"] == "local-admin"  # chats and profile stay
    assert me["person"]["name"] == "Oliver" and me["person"]["recovery"]
    assert [d["name"] for d in me["person"]["devices"]] == ["Laptop"]


def test_an_invited_person_only_looks(api, friend):
    assert friend.role() == "viewer"
    for path in ("people",):
        assert friend.post(path, "get").status_code == 403
    signed = friend.sign("invite", "admin")
    assert friend.post("invites", role="admin", **signed).status_code == 403


def test_pairing_adds_a_device_to_the_same_person(api, boss):
    phone = Device(api)
    code = boss.pair()
    look = api.post("/api/identity/code", json={"code": code}).json()
    assert look == {"new": False, "role": "admin", "by": "Oliver"}
    assert phone.join(code).status_code == 200
    me = phone.post("me", "get").json()
    assert me["person"]["id"] == "local-admin" and me["device"] == phone.key


def test_codes_work_once_and_not_forever(api, boss, monkeypatch):
    code = boss.pair()
    assert Device(api).join(code).status_code == 200
    assert Device(api).join(code).status_code == 410
    code = boss.pair()
    later = time.time() + identity.PAIR_SECONDS + 1
    monkeypatch.setattr(identity.time, "time", lambda: later)
    assert Device(api).join(code).status_code == 410


def test_an_answer_works_once(api, boss):
    signed = boss.sign("login")
    assert boss.login(**signed).status_code == 200
    assert boss.login(**signed).status_code == 401


def test_an_old_answer_does_not_work(api, boss, monkeypatch):
    signed = boss.sign("login")
    later = time.time() + identity.QUESTION_SECONDS + 1
    monkeypatch.setattr(identity.time, "time", lambda: later)
    assert boss.login(**signed).status_code == 401


def test_a_thief_cannot_sign_for_someone_else(api, boss):
    thief = Device(api)
    signed = thief.sign("login", key=boss.key)
    assert thief.post("login", key=boss.key, **signed).status_code == 401
    assert thief.login().status_code == 410  # never joined


def test_a_signature_is_only_good_for_one_thing_and_one_server(api, boss):
    for signed in (
        boss.sign("pair"),
        boss.sign("join"),
        boss.sign("login", extra="x"),
        boss.sign("login", server="A" * 43),
        boss.sign("login", question=f"{int(time.time())}.made-up.{'A' * 43}"),
        boss.sign("login", question="no dots"),
    ):
        assert boss.login(**signed).status_code == 401


def test_a_stolen_login_token_cannot_add_a_device(api, boss):
    thief = Device(api)
    thief.token = boss.token
    bad = thief.sign("pair", key=boss.key)
    assert thief.post("pair", **bad).status_code == 401
    assert thief.post("pair").status_code in (400, 401)
    bad = thief.sign("recovery", thief.key, key=boss.key)
    answer = thief.post("recovery", "put", key=thief.key, **bad)
    assert answer.status_code == 401
    answer = thief.post(
        "devices",
        key=thief.key,
        device="x",
        name="x",
        recovery=thief.key,
        **thief.sign("join", thief.key),
    )
    assert answer.status_code == 409
    assert len(identity.account("local-admin")["devices"]) == 1


def test_a_removed_device_is_out_right_away(api, boss):
    phone = Device(api)
    phone.join(boss.pair())
    left = phone.pair()  # it was stolen and made a code
    assert boss.post(f"devices/{phone.key}", "delete").status_code == 204
    assert phone.role() is None
    assert phone.login().status_code == 410
    assert Device(api).join(left).status_code == 410
    assert boss.role() == "admin"


def test_nobody_removes_someone_elses_device(api, boss, friend):
    friend.post(f"devices/{boss.key}", "delete")
    assert boss.role() == "admin"


def test_blocking_and_roles_work_right_away(api, boss, friend):
    person = friend.post("me", "get").json()["person"]["id"]
    path = f"people/{person}"
    assert boss.post(path, "patch", role="admin").status_code == 204
    assert friend.role() == "admin"
    invite = friend.invite("admin")
    assert boss.post(path, "patch", blocked=True).status_code == 204
    assert friend.role() is None
    assert friend.login().status_code == 403
    assert Device(api).join(invite, "x", "y").status_code == 410
    paper = friend.paper
    new = Device(api)
    assert recover(new, paper).status_code == 403
    assert boss.post(path, "patch", blocked=False).status_code == 204
    assert friend.login().status_code == 200


def test_you_cannot_lock_yourself_out(api, boss):
    answer = boss.post("people/local-admin", "patch", blocked=True)
    assert answer.status_code == 409 and boss.role() == "admin"


def recover(new, paper):
    signed = paper.sign("recover", new.key)
    text = identity.message(
        "recover",
        AuthManager().server_key(),
        signed["question"],
        new.key,
        paper.key,
    )
    return new.post(
        "recover",
        recovery=paper.key,
        key=new.key,
        device="New phone",
        proof=identity.encode(new.secret.sign(text)),
        **signed,
    )


def test_the_recovery_code_brings_you_back(api, boss):
    boss.post(f"devices/{boss.key}", "delete")
    assert boss.login().status_code == 410
    new = Device(api)
    assert recover(new, boss.paper).status_code == 200
    assert new.post("me", "get").json()["person"]["id"] == "local-admin"


def test_the_recovery_code_is_not_a_login(api, boss):
    assert boss.paper.login().status_code == 410
    assert recover(Device(api), Device(api)).status_code == 401


def test_a_new_recovery_code_replaces_the_old_one(api, boss):
    paper = Device(api)
    signed = boss.sign("recovery", paper.key)
    answer = boss.post("recovery", "put", key=paper.key, **signed)
    assert answer.status_code == 204
    assert recover(Device(api), boss.paper).status_code == 401
    assert recover(Device(api), paper).status_code == 200


def test_a_recovery_answer_cannot_be_used_for_another_device(api, boss):
    thief, new = Device(api), Device(api)
    signed = boss.paper.sign("recover", new.key)
    text = identity.message(
        "recover",
        AuthManager().server_key(),
        signed["question"],
        thief.key,
        boss.paper.key,
    )
    answer = thief.post(
        "recover",
        recovery=boss.paper.key,
        key=thief.key,
        device="x",
        proof=identity.encode(thief.secret.sign(text)),
        **signed,
    )
    assert answer.status_code == 401


def test_the_database_has_nothing_to_sign_in_with(api, boss, tmp_path):
    code = boss.pair()
    data = (tmp_path / "identity.sqlite3").read_bytes()
    assert boss.key.encode() in data
    assert boss.secret.private_bytes_raw() not in data
    assert code.encode() not in data and boss.token.encode() not in data
    assert (tmp_path / "identity.sqlite3").stat().st_mode & 0o077 == 0


def test_the_server_proves_who_it_is(api, monkeypatch):
    nonce = identity.encode(b"n" * 32)
    first = api.post("/api/identity/hello", json={"nonce": nonce}).json()
    text = identity.message("server", first["server"], nonce, first["server"])
    assert identity.signed(first["server"], first["signature"], text)
    told = api.get("/api/auth/providers").json()["server"]
    assert told == first["server"]
    other = identity.encode(b"m" * 32)
    text = identity.message("server", first["server"], other, first["server"])
    assert not identity.signed(first["server"], first["signature"], text)


def test_a_key_has_one_spelling(api):
    key = Device(api).key
    assert identity.decode(key, 32)
    for bad in (key + "=", key[:-1], "+" + key[1:], "é" * 43, ""):
        with pytest.raises(identity.Refused):
            identity.decode(bad, 32)
    last = key[:-1] + chr(ord(key[-1]) + 1)  # same bytes, other last letter
    with pytest.raises(identity.Refused):
        identity.decode(last, 32)


def test_only_with_login_on(api, monkeypatch):
    monkeypatch.setenv("ASCH_REQUIRE_AUTH", "false")
    assert api.post("/api/identity/question").status_code == 409


def test_the_same_signature_as_the_website_and_the_phone():
    """The dashboard and the phone app have this test too."""
    secret = Ed25519PrivateKey.from_private_bytes(bytes(range(32)))
    key = identity.encode(secret.public_key().public_bytes_raw())
    assert key == "A6EHv_POEL4dcN0Y50vAmWfk1jCbpQ1fHdyGZBJVMbg"
    text = identity.message("login", "server", "question", key, "extra")
    assert identity.encode(secret.sign(text)) == (
        "QS53aJV9Vn7Ejsq4fvxsZAr6xL9hHQk21e5hIyHlTiHBX0G1w0KABDe2n70_bGTK"
        "AIid6_6-Ck_rd_Ex_Gj_Cg"
    )


def with_key(api, key):
    """What an access key gets you: (sign in, role)."""
    answer = api.post("/api/auth/login", json={"api_key": key})
    if answer.status_code != 200:
        return None
    device = Device(api)
    device.token = answer.json()["access_token"]
    return device


def test_a_second_device_keeps_the_first_recovery_code(api, boss):
    other, paper = with_key(api, "boss-key"), Device(api)
    answer = other.post(
        "devices",
        key=other.key,
        device="Desktop",
        name="Someone",
        recovery=paper.key,
        **other.sign("join", paper.key),
    )
    # so the page knows that it must not show a new code
    assert answer.json()["new"] is False
    assert answer.json()["name"] == "Oliver"
    assert recover(Device(api), paper).status_code == 401
    assert recover(Device(api), boss.paper).status_code == 200


def test_blocking_counts_for_an_access_key_too(api, boss, monkeypatch):
    monkeypatch.setenv("ASCH_API_KEYS", "boss-key:admin,lab-key:operator")
    emma, paper = with_key(api, "lab-key"), Device(api)
    session = emma.token
    emma.post(
        "devices",
        key=emma.key,
        device="Laptop",
        name="Emma",
        recovery=paper.key,
        **emma.sign("join", paper.key),
    )
    person = emma.post("me", "get").json()["person"]["id"]
    path = f"people/{person}"
    assert boss.post(path, "patch", role="admin").status_code == 204
    assert with_key(api, "lab-key").role() == "operator"
    assert boss.post(path, "patch", role="viewer").status_code == 204
    assert with_key(api, "lab-key").role() == "viewer"
    assert boss.post(path, "patch", blocked=True).status_code == 204
    assert with_key(api, "lab-key") is None
    emma.token = session  # the login from before
    assert emma.role() is None


def test_the_owner_always_gets_back_in(api, boss, friend):
    person = friend.post("me", "get").json()["person"]["id"]
    boss.post(f"people/{person}", "patch", role="admin")
    answer = friend.post("people/local-admin", "patch", blocked=True)
    assert answer.status_code == 204 and boss.role() is None
    assert with_key(api, "boss-key").role() == "admin"


def test_nobody_there(api, boss):
    assert (
        boss.post("people/person:x", "patch", role="admin").status_code == 404
    )


def test_live_votes_stop_when_you_are_out(api, boss, friend, monkeypatch):
    """The page can be open for hours, so one check at the start isn't enough."""
    from fastapi import WebSocketDisconnect

    from api.routers import websocket

    monkeypatch.setattr(websocket, "HEARTBEAT", 0.05)
    monkeypatch.setattr(
        websocket.async_redis, "from_url", lambda *a, **k: QuietRedis()
    )
    monkeypatch.setattr(websocket.history, "latest_session", lambda user: None)
    person = friend.post("me", "get").json()["person"]["id"]
    with api.websocket_connect("/api/ws/deliberation") as page:
        page.send_json({"token": friend.token})
        assert page.receive_json()["type"] == "waiting"
        assert page.receive_json()["type"] == "heartbeat"
        boss.post(f"people/{person}", "patch", blocked=True)
        with pytest.raises(WebSocketDisconnect) as closed:
            while True:
                page.receive_json()
    assert closed.value.code == 4401


class QuietRedis:
    """No votes ever come."""

    def pubsub(self):
        return self

    async def __aenter__(self):
        return self

    async def __aexit__(self, *error):
        pass

    async def subscribe(self, channel):
        pass

    async def get_message(self, timeout, **options):
        import asyncio

        await asyncio.sleep(timeout)

    async def aclose(self):
        pass
