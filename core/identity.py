"""
Asch's own accounts. No outside service, no passwords and no email.

Every device makes a secret key that never leaves it, and we only save the public
half. To sign in, the device signs a question that works once. Someone who steals
this database finds nothing that can sign in.

The maths is Ed25519 (RFC 8032) from the "cryptography" package. Don't change it
or write your own. How it all works: doc/identity.md
"""

import base64
import hashlib
import hmac
import os
import secrets
import sqlite3
import time
from contextlib import contextmanager
from typing import Any, Dict, List, Optional

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives.asymmetric.ed25519 import (
    Ed25519PrivateKey,
    Ed25519PublicKey,
)
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat

ROLES = ("viewer", "operator", "admin")
QUESTION_SECONDS = 120
PAIR_SECONDS = 10 * 60
INVITE_SECONDS = 7 * 24 * 3600
MOST_DEVICES = 20

SCHEMA = """
CREATE TABLE IF NOT EXISTS people (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, role TEXT NOT NULL,
    blocked INTEGER NOT NULL DEFAULT 0, joined_at REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS devices (
    key TEXT PRIMARY KEY, person TEXT NOT NULL REFERENCES people(id),
    name TEXT NOT NULL, recovery INTEGER NOT NULL DEFAULT 0,
    added_at REAL NOT NULL, seen_at REAL NOT NULL
);
CREATE INDEX IF NOT EXISTS devices_person ON devices(person);
-- invites (no person yet) and codes that add a device to someone
CREATE TABLE IF NOT EXISTS codes (
    hash TEXT PRIMARY KEY, person TEXT REFERENCES people(id),
    role TEXT NOT NULL, made_by TEXT NOT NULL, expires REAL NOT NULL
);
-- new devices that wait until someone lets them in, see core/knock.py
CREATE TABLE IF NOT EXISTS knocks (
    key TEXT PRIMARY KEY, number TEXT NOT NULL UNIQUE, device TEXT NOT NULL,
    name TEXT NOT NULL, address TEXT NOT NULL, expires REAL NOT NULL
);
-- questions that were answered, so an answer never works twice
CREATE TABLE IF NOT EXISTS answered (
    question TEXT PRIMARY KEY, expires REAL NOT NULL
);
"""


class Refused(Exception):
    """A message for the person, and the HTTP status."""

    def __init__(self, message: str, status: int = 401):
        super().__init__(message)
        self.status = status


@contextmanager
def connect():
    path = os.getenv("ASCH_IDENTITY_DB", "./data/identity.sqlite3")
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    new = not os.path.exists(path)
    db = sqlite3.connect(path, timeout=10)
    try:
        if new:
            os.chmod(path, 0o600)
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA foreign_keys = ON")
        db.executescript(SCHEMA)
        with db:
            yield db
    finally:
        db.close()


# --- keys and signatures ----------------------------------------------------
def encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def decode(text: str, size: int) -> bytes:
    try:
        data = base64.b64decode(
            text + "=" * (-len(text) % 4), altchars=b"-_", validate=True
        )
    except ValueError:
        data = b""
    # the second check: one key must not have two spellings
    if len(data) != size or encode(data) != text:
        raise Refused("That isn't a valid key or signature.", 400)
    return data


def message(
    purpose: str, server: str, question: str, key: str, extra: str = ""
) -> bytes:
    """What a device signs. It says what it's for and for which server, so a
    signature can't be used for anything else. The website and the phone app
    build the same text."""
    return "\n".join(
        ("asch", "v1", purpose, server, question, key, extra)
    ).encode()


def signed(key: str, signature: str, text: bytes) -> bool:
    try:
        Ed25519PublicKey.from_public_bytes(decode(key, 32)).verify(
            decode(signature, 64), text
        )
        return True
    except (InvalidSignature, ValueError):
        return False


class Identity:
    """Accounts of one server. `secret` is ASCH_JWT_SECRET."""

    def __init__(self, secret: str):
        if len(secret) < 32:
            raise Refused("Login isn't set up on this server.", 400)
        self._secret = secret.encode()
        # the server's own key, always the same for the same secret
        self._key = Ed25519PrivateKey.from_private_bytes(
            self._derive("asch-server-key-v1")
        )
        self.server = encode(
            self._key.public_key().public_bytes(Encoding.Raw, PublicFormat.Raw)
        )

    def _derive(self, text: str) -> bytes:
        return hmac.new(self._secret, text.encode(), hashlib.sha256).digest()

    def prove(self, nonce: str) -> str:
        """Shows a phone that this is really its server."""
        decode(nonce, 32)
        return encode(
            self._key.sign(message("server", self.server, nonce, self.server))
        )

    # --- questions ----------------------------------------------------------
    def ask(self) -> str:
        """A random question. We don't save it, we only recognise our own."""
        start = f"{int(time.time())}.{secrets.token_urlsafe(24)}"
        return f"{start}.{encode(self._derive('question ' + start))}"

    def check(
        self,
        db,
        purpose: str,
        key: str,
        question: str,
        signature: str,
        extra="",
    ) -> None:
        wrong = Refused("That didn't work. Please try again.")
        start, _, seal = question.rpartition(".")
        if not hmac.compare_digest(
            seal.encode(), encode(self._derive("question " + start)).encode()
        ):
            raise wrong
        expires = int(start.split(".")[0]) + QUESTION_SECONDS
        text = message(purpose, self.server, question, key, extra)
        if time.time() > expires or not signed(key, signature, text):
            raise wrong
        db.execute("DELETE FROM answered WHERE expires < ?", (time.time(),))
        try:
            db.execute(
                "INSERT INTO answered VALUES (?, ?)", (question, expires)
            )
        except sqlite3.IntegrityError:
            raise wrong from None

    # --- signing in ---------------------------------------------------------
    def sign_in(self, key: str, question: str, signature: str) -> dict:
        with connect() as db:
            self.check(db, "login", key, question, signature)
            row = db.execute(
                "SELECT person FROM devices WHERE key = ? AND recovery = 0",
                (key,),
            ).fetchone()
            if not row:
                raise Refused(
                    "This device isn't connected any more. Use a code from "
                    "another device, or your recovery code.",
                    410,
                )
            return self._enter(db, row["person"], key)

    def _enter(self, db, person: str, key: str) -> dict:
        found = db.execute(
            "SELECT * FROM people WHERE id = ?", (person,)
        ).fetchone()
        if found["blocked"]:
            raise Refused("An admin blocked this account.", 403)
        db.execute(
            "UPDATE devices SET seen_at = ? WHERE key = ?", (time.time(), key)
        )
        return {
            "sub": person,
            "role": found["role"],
            "name": found["name"],
            "device": key,
        }

    # --- joining and adding devices -------------------------------------------
    def look_at_code(self, code: str) -> dict:
        with connect() as db:
            found = self._code(db, code)
            maker = db.execute(
                "SELECT name FROM people WHERE id = ?", (found["made_by"],)
            ).fetchone()
        return {
            "new": found["person"] is None,
            "role": found["role"],
            "by": maker["name"] if maker else "",
        }

    @staticmethod
    def _code(db, code: str):
        found = db.execute(
            "SELECT * FROM codes WHERE hash = ? AND expires > ?",
            (_hash(code), time.time()),
        ).fetchone()
        if not found:
            raise Refused(
                "This code was already used or is too old. Ask for a new one.",
                410,
            )
        return found

    def join(
        self,
        code: str,
        key: str,
        question: str,
        signature: str,
        device: str,
        name: str = "",
        recovery: str = "",
    ) -> dict:
        """Use an invite (a new person) or a pairing code (one more device)."""
        with connect() as db:
            db.execute("BEGIN IMMEDIATE")  # two people can't use one code
            self.check(db, "join", key, question, signature, recovery)
            found = self._code(db, code)
            db.execute("DELETE FROM codes WHERE hash = ?", (found["hash"],))
            person = found["person"]
            if person is None:
                if not name or not recovery:
                    raise Refused("Your name is missing.", 400)
                person = "person:" + secrets.token_hex(12)
                self.add_person(db, person, name, found["role"])
                self._set_recovery(db, person, recovery)
            self.add_device(db, person, key, device)
            return self._enter(db, person, key)

    def first_device(
        self,
        user: dict,
        key: str,
        question: str,
        signature: str,
        device: str,
        name: str,
        recovery: str,
    ) -> dict:
        """For someone who signed in with an access key: they stay the same
        person, and from now on this device is enough."""
        person = user["sub"]
        with connect() as db:
            self.check(db, "join", key, question, signature, recovery)
            new = not db.execute(
                "SELECT 1 FROM people WHERE id = ?", (person,)
            ).fetchone()
            if new:
                self.add_person(db, person, name, user["role"])
                self._set_recovery(db, person, recovery)
            self.add_device(db, person, key, device)
            # not new: the recovery code they already have stays the right one
            return {**self._enter(db, person, key), "new": new}

    def recover(
        self,
        recovery: str,
        key: str,
        question: str,
        signature: str,
        proof: str,
        device: str,
    ) -> dict:
        """The printed code signs for the new device, and the new device shows
        that it has its key."""
        with connect() as db:
            text = message("recover", self.server, question, key, recovery)
            if not signed(key, proof, text):
                raise Refused("That didn't work. Please try again.")
            self.check(db, "recover", recovery, question, signature, key)
            row = db.execute(
                "SELECT person FROM devices WHERE key = ? AND recovery = 1",
                (recovery,),
            ).fetchone()
            if not row:
                raise Refused("That recovery code doesn't belong to anyone.")
            self.add_device(db, row["person"], key, device)
            return self._enter(db, row["person"], key)

    @staticmethod
    def add_person(db, person: str, name: str, role: str) -> None:
        """Nothing happens if they're already here."""
        db.execute(
            "INSERT OR IGNORE INTO people (id, name, role, joined_at)"
            " VALUES (?,?,?,?)",
            (person, name, role, time.time()),
        )

    @staticmethod
    def add_device(
        db, person: str, key: str, name: str, recovery: bool = False
    ) -> None:
        decode(key, 32)
        count = db.execute(
            "SELECT COUNT(*) FROM devices WHERE person = ?", (person,)
        ).fetchone()[0]
        if count >= MOST_DEVICES:
            raise Refused("Too many devices. Remove one first.", 409)
        now = time.time()
        try:
            db.execute(
                "INSERT INTO devices VALUES (?, ?, ?, ?, ?, ?)",
                (key, person, name, int(recovery), now, now),
            )
        except sqlite3.IntegrityError:
            raise Refused("This key is already in use.", 409) from None

    def _set_recovery(self, db, person: str, key: str) -> None:
        db.execute(
            "DELETE FROM devices WHERE person = ? AND recovery = 1", (person,)
        )
        self.add_device(db, person, key, "Recovery code", recovery=True)

    # --- your account -------------------------------------------------------
    def confirm(
        self, db, user: dict, purpose: str, question, signature, extra=""
    ) -> None:
        """A stolen login token must not be enough to add a device for good.
        So a device signs again. An access key is a secret of its own."""
        if user.get("device"):
            self.check(db, purpose, user["device"], question, signature, extra)

    def pairing_code(self, user: dict, question: str, signature: str) -> str:
        code = secrets.token_urlsafe(18)
        with connect() as db:
            self.confirm(db, user, "pair", question, signature)
            if not db.execute(
                "SELECT 1 FROM people WHERE id = ?", (user["sub"],)
            ).fetchone():
                raise Refused("Make a key for this device first.", 409)
            self._save_code(
                db, code, user["sub"], user["role"], user["sub"], PAIR_SECONDS
            )
        return code

    def add_owner(self, person: str) -> None:
        """On the computer Asch runs on you never had to make an account."""
        with connect() as db:
            self.add_person(db, person, "Owner", "admin")

    def invite(
        self, user: dict, role: str, question: str, signature: str
    ) -> str:
        if role not in ROLES:
            raise Refused("That role doesn't exist.", 400)
        code = secrets.token_urlsafe(18)
        with connect() as db:
            self.confirm(db, user, "invite", question, signature, role)
            self._save_code(db, code, None, role, user["sub"], INVITE_SECONDS)
        return code

    @staticmethod
    def _save_code(db, code, person, role, maker, seconds) -> None:
        now = time.time()
        db.execute("DELETE FROM codes WHERE expires < ?", (now,))
        db.execute(
            "INSERT INTO codes VALUES (?, ?, ?, ?, ?)",
            (_hash(code), person, role, maker, now + seconds),
        )

    def new_recovery(
        self, user: dict, key: str, question: str, signature: str
    ) -> None:
        with connect() as db:
            self.confirm(db, user, "recovery", question, signature, key)
            self._set_recovery(db, user["sub"], key)

    def remove_device(self, user: dict, key: str) -> None:
        with connect() as db:
            db.execute(
                "DELETE FROM devices WHERE key = ? AND person = ?"
                " AND recovery = 0",
                (key, user["sub"]),
            )
            # it may have been stolen, so its open codes go too
            db.execute("DELETE FROM codes WHERE made_by = ?", (user["sub"],))

    # --- people, for admins -------------------------------------------------
    def change_person(
        self,
        user: dict,
        person: str,
        role: Optional[str] = None,
        blocked: Optional[bool] = None,
    ) -> None:
        if person == user["sub"]:
            raise Refused("Another admin has to change your account.", 409)
        if role is not None and role not in ROLES:
            raise Refused("That role doesn't exist.", 400)
        with connect() as db:
            if not db.execute(
                "SELECT 1 FROM people WHERE id = ?", (person,)
            ).fetchone():
                raise Refused("There's nobody with that account.", 404)
            if role is not None:
                db.execute(
                    "UPDATE people SET role = ? WHERE id = ?", (role, person)
                )
            if blocked is not None:
                db.execute(
                    "UPDATE people SET blocked = ? WHERE id = ?",
                    (int(blocked), person),
                )
            # also the invites they made: they may not decide that any more
            db.execute(
                "DELETE FROM codes WHERE person = ? OR made_by = ?",
                (person, person),
            )


def _hash(code: str) -> str:
    return hashlib.sha256(code.encode()).hexdigest()


def current(claims: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    """Looked up for every request, so a removed device or a blocked person is
    out right away and a new role works right away."""
    with connect() as db:
        row = db.execute(
            "SELECT p.id, p.name, p.role FROM devices d"
            " JOIN people p ON p.id = d.person"
            " WHERE d.key = ? AND d.recovery = 0 AND p.id = ?"
            " AND p.blocked = 0",
            (claims["device"], claims["sub"]),
        ).fetchone()
    return row and {**claims, "role": row["role"], "name": row["name"]}


def limit(info: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    """For someone with an access key who also has an account: blocking them
    counts for the key too, and the lower of the two roles."""
    with connect() as db:
        row = db.execute(
            "SELECT role, blocked FROM people WHERE id = ?",
            (info.get("sub"),),
        ).fetchone()
    if not row:
        return info
    if row["blocked"]:
        return None
    if info.get("role") in ROLES:  # a typo in .env stays as useless as it is
        lower = min(info["role"], row["role"], key=ROLES.index)
        info = {**info, "role": lower}
    return info


def account(person: str) -> Optional[Dict[str, Any]]:
    with connect() as db:
        found = db.execute(
            "SELECT id, name, role FROM people WHERE id = ?", (person,)
        ).fetchone()
        devices = db.execute(
            "SELECT key, name, recovery, added_at, seen_at FROM devices"
            " WHERE person = ? ORDER BY added_at",
            (person,),
        ).fetchall()
    if not found:
        return None
    return {
        **dict(found),
        "devices": [dict(d) for d in devices if not d["recovery"]],
        "recovery": any(d["recovery"] for d in devices),
    }


def everyone() -> List[Dict[str, Any]]:
    with connect() as db:
        rows = db.execute(
            "SELECT p.id, p.name, p.role, p.blocked, p.joined_at,"
            " COUNT(d.key) AS devices, MAX(d.seen_at) AS seen_at"
            " FROM people p LEFT JOIN devices d"
            " ON d.person = p.id AND d.recovery = 0"
            " GROUP BY p.id ORDER BY p.joined_at"
        ).fetchall()
    return [{**dict(row), "blocked": bool(row["blocked"])} for row in rows]
