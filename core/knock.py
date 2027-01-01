"""
Let a new device in from a computer that's already in, without setting up login.

The new device shows a number and waits. You type that number on a computer
that's already in. So you can't let in a stranger who knocks at the same moment:
they have another number.
"""

import secrets
import time
from typing import Any, Dict, List

from core import identity
from core.identity import Identity, Refused

WAIT_SECONDS = 5 * 60
MOST_WAITING = 10


def knock(
    ids: Identity,
    key: str,
    question: str,
    signature: str,
    device: str,
    name: str,
    address: str,
) -> str:
    """Gives back the number that the new device has to show."""
    now = time.time()
    with identity.connect() as db:
        db.execute("BEGIN IMMEDIATE")
        ids.check(db, "knock", key, question, signature, name)
        if db.execute(
            "SELECT 1 FROM devices WHERE key = ?", (key,)
        ).fetchone():
            raise Refused("This key is already in use.", 409)
        # one place in the line for everyone
        db.execute(
            "DELETE FROM knocks WHERE expires < ? OR address = ? OR key = ?",
            (now, address, key),
        )
        taken = {row[0] for row in db.execute("SELECT number FROM knocks")}
        if len(taken) >= MOST_WAITING:
            raise Refused("Too many devices are waiting. Try it later.", 429)
        number = ""
        while not number or number in taken:
            number = f"{secrets.randbelow(10000):04}"
        db.execute(
            "INSERT INTO knocks VALUES (?, ?, ?, ?, ?, ?)",
            (key, number, device, name, address, now + WAIT_SECONDS),
        )
    return number


def is_waiting(key: str) -> bool:
    with identity.connect() as db:
        row = db.execute(
            "SELECT 1 FROM knocks WHERE key = ? AND expires > ?",
            (key, time.time()),
        ).fetchone()
    return bool(row)


def waiting() -> List[Dict[str, Any]]:
    """Who is at the door. Without the numbers, you have to look for yourself."""
    with identity.connect() as db:
        rows = db.execute(
            "SELECT key, device, name FROM knocks WHERE expires > ?"
            " ORDER BY expires",
            (time.time(),),
        ).fetchall()
    return [dict(row) for row in rows]


def let_in(
    ids: Identity,
    user: dict,
    number: str,
    mine: bool,
    question: str = "",
    signature: str = "",
) -> dict:
    """`mine`: one more device for you. If not, it's a new person who can only
    look until you change that."""
    with identity.connect() as db:
        db.execute("BEGIN IMMEDIATE")
        extra = f"{number} {'mine' if mine else 'viewer'}"
        ids.confirm(db, user, "let-in", question, signature, extra)
        found = db.execute(
            "SELECT * FROM knocks WHERE number = ? AND expires > ?",
            (number, time.time()),
        ).fetchone()
        if not found:
            raise Refused("No device that's waiting shows that number.", 404)
        db.execute("DELETE FROM knocks WHERE key = ?", (found["key"],))
        person, role = user["sub"], user["role"]
        if not mine:
            person, role = "person:" + secrets.token_hex(12), "viewer"
        ids.add_person(db, person, found["name"], role)
        ids.add_device(db, person, found["key"], found["device"])
    return {"sub": person, "key": found["key"], "name": found["name"]}


def send_away(key: str) -> None:
    with identity.connect() as db:
        db.execute("DELETE FROM knocks WHERE key = ?", (key,))
