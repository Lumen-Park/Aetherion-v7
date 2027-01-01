"""This server's side of blind checks: its key, the groups it knows, the events
and its own answers before they're opened."""

import base64
import ipaddress
import json
import os
import secrets
import sqlite3
import time
from contextlib import contextmanager
from typing import Any, Dict, List
from urllib.parse import urlsplit

import httpx
from cryptography.hazmat.primitives.asymmetric.ed25519 import (
    Ed25519PrivateKey,
)

from core.identity import decode, encode, signed
from network import blind
from network.store import Problem

CARD = "asch-group:"
SYNC_SECONDS = 300
MOST_BYTES = 4_000_000

SCHEMA = """
CREATE TABLE IF NOT EXISTS me (
    id INTEGER PRIMARY KEY CHECK (id = 1), secret BLOB NOT NULL,
    name TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS groups (
    key TEXT PRIMARY KEY, name TEXT NOT NULL,
    address TEXT NOT NULL DEFAULT '', added_at REAL NOT NULL,
    seen_at REAL
);
CREATE TABLE IF NOT EXISTS events (
    id TEXT PRIMARY KEY, claim TEXT NOT NULL, json TEXT NOT NULL,
    got_at REAL NOT NULL
);
CREATE INDEX IF NOT EXISTS events_claim ON events(claim);
-- our own answers. They only leave this table after everyone locked theirs.
CREATE TABLE IF NOT EXISTS answers (
    claim TEXT PRIMARY KEY, answer TEXT NOT NULL, nonce TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS used (nonce TEXT PRIMARY KEY, at REAL NOT NULL);
"""


@contextmanager
def connect():
    path = os.getenv("ASCH_BLIND_DB", "./data/blind.sqlite3")
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    new = not os.path.exists(path)
    db = sqlite3.connect(path, timeout=10)
    try:
        if new:
            os.chmod(path, 0o600)
        db.row_factory = sqlite3.Row
        db.executescript(SCHEMA)
        with db:
            db.execute("BEGIN IMMEDIATE")
            db.execute(
                "INSERT OR IGNORE INTO me (id, secret) VALUES (1, ?)",
                (secrets.token_bytes(32),),
            )
            yield db
    finally:
        db.close()


def _me(db):
    row = db.execute("SELECT secret, name FROM me").fetchone()
    return Ed25519PrivateKey.from_private_bytes(row["secret"]), row["name"]


def _named(db):
    secret, name = _me(db)
    if not name:
        raise Problem(409, "Give your group a name first.")
    return secret, name


# --- our group and the others -------------------------------------------------
def about_us(address: str = "") -> dict:
    with connect() as db:
        secret, name = _me(db)
    key = blind.public(secret)
    return {
        "key": key,
        "name": name,
        "fingerprint": blind.fingerprint(key),
        "card": name and make_card(secret, name, address),
    }


def rename(name: str) -> None:
    with connect() as db:
        db.execute("UPDATE me SET name = ?", (name,))


def _card_text(card: dict) -> bytes:
    parts = (card["key"], card["name"], card["address"])
    return b"asch\nv1\ngroup\n" + blind.canonical(parts)


def make_card(secret, name: str, address: str) -> str:
    card = {"key": blind.public(secret), "name": name, "address": address}
    card["signature"] = encode(secret.sign(_card_text(card)))
    return CARD + encode(blind.canonical(card))


def read_card(text: str) -> dict:
    wrong = Problem(422, "That isn't a group card from Asch.")
    try:
        data = text.strip().removeprefix(CARD)
        card = json.loads(
            base64.urlsafe_b64decode(data + "=" * (-len(data) % 4))
        )
        blind.Group(key=card["key"], name=card["name"])
        if set(card) != {"key", "name", "address", "signature"}:
            raise wrong
        if not signed(card["key"], card["signature"], _card_text(card)):
            raise wrong
    except (ValueError, KeyError, TypeError):
        raise wrong from None
    if card["address"] and not is_safe(card["address"]):
        card["address"] = ""
    return card


def is_safe(address: str) -> bool:
    """https, or plain http to a computer nearby or on your Tailscale."""
    try:
        parts = urlsplit(address)
        host, _ = parts.hostname or "", parts.port
    except ValueError:
        return False
    if parts.path not in ("", "/") or parts.query or parts.username:
        return False
    if parts.scheme == "https":
        return bool(host)
    if parts.scheme != "http":
        return False
    try:
        ip = ipaddress.ip_address(host)
        return not ip.is_global and not ip.is_link_local
    except ValueError:
        return host == "localhost" or host.endswith((".local", ".ts.net"))


def add_group(card_text: str) -> dict:
    card = read_card(card_text)
    with connect() as db:
        if card["key"] == blind.public(_me(db)[0]):
            raise Problem(
                409, "That's your own card. Send it to the other group."
            )
        db.execute(
            "INSERT INTO groups (key, name, address, added_at)"
            " VALUES (?, ?, ?, ?) ON CONFLICT (key) DO UPDATE"
            " SET name = excluded.name, address = excluded.address",
            (card["key"], card["name"], card["address"], time.time()),
        )
    return {
        "name": card["name"],
        "fingerprint": blind.fingerprint(card["key"]),
    }


def remove_group(key: str) -> None:
    with connect() as db:
        db.execute("DELETE FROM groups WHERE key = ?", (key,))


def groups() -> List[dict]:
    with connect() as db:
        rows = db.execute("SELECT * FROM groups ORDER BY name").fetchall()
    return [
        {**dict(row), "fingerprint": blind.fingerprint(row["key"])}
        for row in rows
    ]


# --- events ------------------------------------------------------------------
def _events(db, claim: str) -> List[dict]:
    rows = db.execute(
        "SELECT json FROM events WHERE claim = ? ORDER BY got_at, id", (claim,)
    )
    return [json.loads(row["json"]) for row in rows]


def _claim(db, claim: str) -> dict:
    row = db.execute(
        "SELECT json FROM events WHERE id = ? AND claim = id", (claim,)
    ).fetchone()
    if not row:
        raise Problem(404, "There is no such blind check here.")
    return json.loads(row["json"])


def _keep(db, event: dict) -> bool:
    """Saves an event we made or checked. False if we already had it."""
    return (
        db.execute(
            "INSERT OR IGNORE INTO events VALUES (?, ?, ?, ?)",
            (
                event["id"],
                blind.claim_id(event),
                json.dumps(event, ensure_ascii=False),
                time.time(),
            ),
        ).rowcount
        == 1
    )


def _say(db, kind: str, body: dict, claim: str = "") -> dict:
    secret, name = _named(db)
    event = blind.make(secret, name, kind, body, int(time.time()), claim)
    _keep(db, event)
    return event


def _take(db, events: List[Any]) -> int:
    """Events from someone else. We only keep what belongs to a check we're in
    and comes from a group that's in it too."""
    us = blind.public(_me(db)[0])
    new, touched = 0, set()
    for event in sorted(
        (blind.check(event) for event in events),
        key=lambda e: e["type"] != "claim",
    ):
        if event["type"] == "claim":
            claim = event
        else:
            try:
                claim = _claim(db, event["claim"])
            except Problem:
                continue
        people = blind.groups_in(claim)
        if us not in people or event["from"] not in people:
            continue
        count = db.execute(
            "SELECT COUNT(*) FROM events WHERE claim = ?", (claim["id"],)
        ).fetchone()[0]
        if count < blind.MOST_EVENTS and _keep(db, event):
            new += 1
            touched.add(claim["id"])
    for claim in touched:
        _open_if_ready(db, claim)
    return new


def _open_if_ready(db, claim_id: str) -> None:
    """Our answer goes out when everyone has locked theirs, never earlier."""
    claim, events = _claim(db, claim_id), _events(db, claim_id)
    us = blind.public(_me(db)[0])
    state = blind.replay(claim, events)
    mine = next(g for g in state["groups"] if g["key"] == us)
    saved = db.execute(
        "SELECT * FROM answers WHERE claim = ?", (claim_id,)
    ).fetchone()
    if state["ready"] and saved and not mine["opened"]:
        body = {
            "answer": json.loads(saved["answer"]),
            "nonce": saved["nonce"],
        }
        _say(db, "open", body, claim_id)


# --- what people do ------------------------------------------------------------
def new_claim(title: str, claim: str, method: str, invited: List[str]) -> str:
    with connect() as db:
        known = {
            row["key"]: row["name"]
            for row in db.execute("SELECT key, name FROM groups")
        }
        if not set(invited) <= set(known):
            raise Problem(422, "You don't know one of these groups.")
        body = {
            "title": title,
            "claim": claim,
            "method": method,
            "invited": [
                {"key": key, "name": known[key]}
                for key in dict.fromkeys(invited)
            ],
        }
        return _say(db, "claim", body)["id"]


def lock(claim_id: str, answer: dict) -> None:
    answer = blind.Answer(**answer).model_dump()
    with connect() as db:
        claim = _claim(db, claim_id)
        us = blind.public(_me(db)[0])
        state = blind.replay(claim, _events(db, claim_id))
        mine = next(g for g in state["groups"] if g["key"] == us)
        if mine["locked"]:
            raise Problem(
                409, "Your answer is locked, you can't change it any more."
            )
        if state["ready"]:
            raise Problem(409, "This check is closed.")
        nonce = encode(secrets.token_bytes(32))
        db.execute(
            "INSERT INTO answers VALUES (?, ?, ?)",
            (claim_id, json.dumps(answer, ensure_ascii=False), nonce),
        )
        _say(
            db,
            "lock",
            {"seal": blind.seal(claim_id, us, answer, nonce)},
            claim_id,
        )
        _open_if_ready(db, claim_id)


def close(claim_id: str) -> None:
    """Don't wait any longer for groups that never answered."""
    with connect() as db:
        claim, events = _claim(db, claim_id), _events(db, claim_id)
        if claim["from"] != blind.public(_me(db)[0]):
            raise Problem(
                403, "Only the group that made the claim can do that."
            )
        if blind.replay(claim, events)["ready"]:
            raise Problem(409, "It's already open.")
        # one per group, also if a group sent more
        found = {}
        for event in sorted(events, key=lambda e: e["id"]):
            if event["type"] == "lock":
                found.setdefault(event["from"], event["id"])
        locks = sorted(found.values())
        if len(locks) < 2:
            raise Problem(409, "At least two groups have to lock an answer.")
        _say(db, "close", {"locks": locks}, claim_id)
        _open_if_ready(db, claim_id)


def share(claim_id: str, other: str, what: str, note: str) -> None:
    with connect() as db:
        claim = _claim(db, claim_id)
        us = blind.public(_me(db)[0])
        if other == us or other not in blind.groups_in(claim):
            raise Problem(422, "That group isn't in this check.")
        state = blind.replay(claim, _events(db, claim_id))
        if not state["ready"]:
            raise Problem(409, "You can say this after the answers are open.")
        _say(
            db, "share", {"other": other, "what": what, "note": note}, claim_id
        )


# --- reading --------------------------------------------------------------------
def _view(db, claim: dict) -> dict:
    us = blind.public(_me(db)[0])
    events = _events(db, claim["id"])
    state = blind.replay(claim, events)
    mine = next(g for g in state["groups"] if g["key"] == us)
    saved = db.execute(
        "SELECT answer FROM answers WHERE claim = ?", (claim["id"],)
    ).fetchone()
    # a group could break the rules and open early. Don't show it to people who
    # still have to answer.
    hidden = not mine["locked"] and not state["ready"]
    for group in state["groups"]:
        group["fingerprint"] = blind.fingerprint(group["key"])
        group["us"] = group["key"] == us
        if hidden:
            group["answer"] = None
    return {
        **claim["body"],
        **state,
        "at": claim["at"],
        "by": claim["from"],
        "ours": claim["from"] == us,
        "hidden": hidden,
        "my_answer": json.loads(saved["answer"]) if saved else None,
        "todo": not mine["locked"] and not state["ready"],
        "outcome": (
            None if hidden or not state["ready"] else blind.outcome(state)
        ),
    }


def checks() -> List[dict]:
    with connect() as db:
        rows = db.execute(
            "SELECT json FROM events WHERE id = claim ORDER BY got_at DESC"
        ).fetchall()
        return [_view(db, json.loads(row["json"])) for row in rows]


def one(claim_id: str) -> dict:
    with connect() as db:
        return _view(db, _claim(db, claim_id))


def proof(claim_id: str) -> dict:
    with connect() as db:
        claim = _claim(db, claim_id)
        events = _events(db, claim_id)
        # we still have to answer, so the file can't show us theirs either
        if _view(db, claim)["hidden"]:
            events = [e for e in events if e["type"] != "open"]
        return blind.bundle(events)


def take_file(data: Any) -> dict:
    try:
        events = blind.read_bundle(data)
    except blind.Invalid as error:
        raise Problem(422, str(error)) from None
    claims = [e for e in events if e["type"] == "claim"]
    if len(claims) != 1:
        raise Problem(422, "A file has to be about one claim.")
    with connect() as db:
        us = blind.public(_me(db)[0])
        if us not in blind.groups_in(claims[0]):
            raise Problem(
                422, "Your group isn't in this check. Send them your card."
            )
        return {"new": _take(db, events), "claim": claims[0]["id"]}


# --- two servers --------------------------------------------------------------
def _events_for(db, key: str) -> List[dict]:
    found = []
    for row in db.execute("SELECT json FROM events WHERE id = claim"):
        claim = json.loads(row["json"])
        if key in blind.groups_in(claim):
            found += _events(db, claim["id"])
    return found


def _letter(body: dict) -> bytes:
    return b"asch\nv1\nblind-sync\n" + blind.canonical(
        {name: value for name, value in body.items() if name != "signature"}
    )


def letter_to(key: str) -> dict:
    with connect() as db:
        secret, _ = _named(db)
        body = {
            "from": blind.public(secret),
            "to": key,
            "at": int(time.time()),
            "nonce": encode(secrets.token_bytes(32)),
            "events": _events_for(db, key),
        }
    body["signature"] = encode(secret.sign(_letter(body)))
    return body


def answer_letter(body: Dict[str, Any]) -> dict:
    """Another server sends what it has and gets what we have. Only for groups
    we know, only about checks they're in."""
    no = Problem(403, "This server doesn't know your group.")
    try:
        sender, to, at = body["from"], body["to"], body["at"]
        decode(body["nonce"], 32)
        fresh = abs(time.time() - at) < SYNC_SECONDS
        real = signed(sender, body["signature"], _letter(body))
        events = body["events"][: blind.MOST_EVENTS * 10]
    except Exception:
        raise Problem(422, "That isn't a letter from Asch.") from None
    with connect() as db:
        us = blind.public(_me(db)[0])
        known = db.execute(
            "SELECT 1 FROM groups WHERE key = ?", (sender,)
        ).fetchone()
        if not (real and fresh and known and to == us):
            raise no
        db.execute(
            "DELETE FROM used WHERE at < ?", (time.time() - 2 * SYNC_SECONDS,)
        )
        try:
            db.execute(
                "INSERT INTO used VALUES (?, ?)", (body["nonce"], time.time())
            )
        except sqlite3.IntegrityError:
            raise no from None
        try:
            _take(db, events)
        except blind.Invalid as error:
            raise Problem(422, str(error)) from None
        db.execute(
            "UPDATE groups SET seen_at = ? WHERE key = ?",
            (time.time(), sender),
        )
        return {"events": _events_for(db, sender)}


def _post(url: str, body: dict) -> httpx.Response:
    return httpx.post(url, json=body, timeout=15, follow_redirects=False)


def exchange(key: str) -> int:
    """Ask one group's server. The number of new things we got."""
    with connect() as db:
        row = db.execute(
            "SELECT * FROM groups WHERE key = ?", (key,)
        ).fetchone()
    if not row or not row["address"]:
        raise Problem(422, "That group has no address. Send a file instead.")
    if not is_safe(row["address"]):
        raise Problem(422, "That group's address isn't encrypted.")
    url = row["address"].rstrip("/") + "/api/blind/sync"
    unreachable = Problem(502, f"Can't reach {row['name']} right now.")
    try:
        answer = _post(url, letter_to(key))
        if answer.status_code == 403:
            raise Problem(409, f"{row['name']} has to add your card first.")
        if answer.status_code != 200 or len(answer.content) > MOST_BYTES:
            raise unreachable
        events = answer.json()["events"]
        with connect() as db:
            new = _take(db, events)
            db.execute(
                "UPDATE groups SET seen_at = ? WHERE key = ?",
                (time.time(), key),
            )
        # our answer may have opened just now, so they get it right away
        if new:
            _post(url, letter_to(key))
        return new
    except (httpx.HTTPError, ValueError, KeyError, TypeError):
        raise unreachable from None
