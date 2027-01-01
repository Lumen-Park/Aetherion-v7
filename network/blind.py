"""
Blind checks: groups test the same claim without seeing each other's answers.

There is no server in the middle. Everything a group says is a signed "event",
so it doesn't matter how it travels: two Asch servers can talk, or people can send
each other a file. This file has the rules and no database, so anyone can use it
to check the proof (scripts/verify_blind_check.py). How it works for people:
doc/blind-checks.md
"""

import base64
import hashlib
import itertools
import json
import re
import unicodedata
from typing import Annotated, Any, Dict, List, Literal, Optional

from cryptography.hazmat.primitives.asymmetric.ed25519 import (
    Ed25519PrivateKey,
)
from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from core.identity import encode, signed

MOST_GROUPS = 12
MOST_EVENTS = 400
WORDS = {
    "holds": "the claim holds",
    "fails": "the claim doesn't hold",
    "unclear": "it's not clear",
}

# How much two checks depend on each other if they share something, from 0 (not
# at all) to 1 (the same check twice). These are our choice and not a law of
# nature, so every result says what was shared. Change them in the open.
SHARED = {
    "data": 0.9,
    "people": 0.5,
    "code": 0.3,
    "model": 0.3,
    "funding": 0.1,
}


def words(most: int, least: int = 0):
    return Annotated[
        str,
        StringConstraints(
            strip_whitespace=True, min_length=least, max_length=most
        ),
    ]


Key = Annotated[str, StringConstraints(pattern=r"^[\w-]{43}$")]
Hash = Annotated[str, StringConstraints(pattern=r"^[0-9a-f]{64}$")]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Group(Strict):
    key: Key
    name: words(80, 1)


class Claim(Strict):
    title: words(200, 1)
    claim: words(2000, 1)
    method: words(8000, 1)
    invited: List[Group] = Field(min_length=1, max_length=MOST_GROUPS - 1)


class Answer(Strict):
    """What a group found, and what it used. All of it is locked."""

    result: Literal[tuple(WORDS)]
    text: words(8000, 1)
    effect: words(300) = ""
    size: Optional[int] = Field(default=None, ge=1, le=10**12)
    data: words(300, 1)
    data_hash: Optional[Hash] = None
    people: List[words(120, 1)] = Field(default=[], max_length=30)
    code: words(300) = ""
    model: words(120) = ""
    funding: List[words(120, 1)] = Field(default=[], max_length=10)


class Lock(Strict):
    seal: Hash


class Open(Strict):
    answer: Answer
    nonce: Key


class Close(Strict):
    """The group that made the claim stops waiting. Only these locks count."""

    locks: List[Hash] = Field(min_length=2, max_length=MOST_GROUPS)


class Share(Strict):
    """Something the answers didn't say: what we share with another group."""

    other: Key
    what: Literal[tuple(SHARED)]
    note: words(1000, 1)


BODIES = {
    "claim": Claim,
    "lock": Lock,
    "open": Open,
    "close": Close,
    "share": Share,
}


class Invalid(ValueError):
    pass


# --- signed events ----------------------------------------------------------
def canonical(data: Any) -> bytes:
    """The same bytes for the same content, on every computer."""
    return json.dumps(
        data,
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=False,
        allow_nan=False,
    ).encode()


def digest(data: Any) -> str:
    return hashlib.sha256(canonical(data)).hexdigest()


def _text(event_id: str) -> bytes:
    return f"asch\nv1\nblind-check\n{event_id}".encode()


def public(secret: Ed25519PrivateKey) -> str:
    return encode(secret.public_key().public_bytes_raw())


def make(
    secret: Ed25519PrivateKey,
    name: str,
    kind: str,
    body: dict,
    at: int,
    claim: str = "",
) -> dict:
    event = {
        "v": 1,
        "type": kind,
        "claim": claim,
        "from": public(secret),
        "name": name,
        "at": int(at),
        "body": BODIES[kind](**body).model_dump(),
    }
    event["id"] = digest(event)
    event["signature"] = encode(secret.sign(_text(event["id"])))
    return event


class Event(Strict):
    v: Literal[1]
    type: Literal[tuple(BODIES)]
    claim: Annotated[str, StringConstraints(pattern=r"^([0-9a-f]{64})?$")]
    sender: Key = Field(alias="from")
    name: words(80, 1)
    at: Annotated[int, Field(ge=0, lt=2**53)]
    body: Dict[str, Any]
    id: Hash
    signature: Annotated[str, StringConstraints(pattern=r"^[\w-]{86}$")]


def check(event: Any) -> dict:
    """The event if it's real and nobody changed a letter, else Invalid."""
    try:
        found = Event.model_validate(event, strict=True)
        body = BODIES[found.type].model_validate(event["body"], strict=True)
        # every field has to be there as it was signed, also the empty ones
        if body.model_dump() != event["body"]:
            raise ValueError("changed")
        content = {
            name: value
            for name, value in event.items()
            if name not in ("id", "signature")
        }
        if digest(content) != event["id"]:
            raise ValueError("changed")
    except (ValueError, TypeError, KeyError) as error:
        raise Invalid(
            "This isn't a valid event, or it was changed."
        ) from error
    if not signed(event["from"], event["signature"], _text(event["id"])):
        raise Invalid("The signature is wrong.")
    if (event["type"] == "claim") == bool(event["claim"]):
        raise Invalid("This event belongs to no claim.")
    return event


def seal(claim: str, sender: str, answer: dict, nonce: str) -> str:
    """Goes out when you lock your answer. It gives nothing away, and the answer
    can't be changed any more. Your own key is in it, so nobody can copy it."""
    return digest(
        {"claim": claim, "from": sender, "answer": answer, "nonce": nonce}
    )


def fingerprint(key: str) -> str:
    """Short enough to read to someone on the phone."""
    text = base64.b32encode(hashlib.sha256(key.encode()).digest()).decode()
    return "-".join(text[i : i + 4] for i in range(0, 16, 4))


# --- what happened, from the events -----------------------------------------
def claim_id(event: dict) -> str:
    return event["claim"] or event["id"]


def groups_in(claim: dict) -> Dict[str, str]:
    """Everyone who takes part, key -> name. The one who made it is first."""
    everyone = {claim["from"]: claim["name"]}
    for group in claim["body"]["invited"]:
        everyone.setdefault(group["key"], group["name"])
    return everyone


def replay(claim: dict, events: List[dict]) -> dict:
    """Where a blind check is now. The order of the events doesn't matter, so
    every group comes to the same result."""
    groups = groups_in(claim)
    by = {key: {"locks": {}, "opens": {}, "shares": []} for key in groups}
    closes = {}
    for event in events:
        sender = by.get(event["from"])
        if claim_id(event) != claim["id"] or sender is None:
            continue
        if event["type"] == "lock":
            sender["locks"][event["id"]] = event
        elif event["type"] == "open":
            sender["opens"][event["id"]] = event
        elif event["type"] == "share" and event["body"]["other"] in groups:
            sender["shares"].append(event)
        elif event["type"] == "close" and event["from"] == claim["from"]:
            closes[event["id"]] = event

    # A close only counts when we have every lock in it, one per group. Else a
    # group could lock two answers, see ours, and then show the one that fits.
    senders = {
        lock: key for key, group in by.items() for lock in group["locks"]
    }
    valid = [
        event
        for event in closes.values()
        if all(lock in senders for lock in event["body"]["locks"])
        and len({senders[lock] for lock in event["body"]["locks"]})
        == len(event["body"]["locks"])
    ]
    # Someone could close, read the answers, lock their own and close again. So
    # a lock has to be in every close.
    closed = None
    if valid:
        closed = set.intersection(*(set(e["body"]["locks"]) for e in valid))
    everyone_locked = all(group["locks"] for group in by.values())
    checks = [
        _group(claim["id"], key, groups[key], by[key], closed)
        for key in groups
    ]
    return {
        "id": claim["id"],
        "ready": everyone_locked or closed is not None,
        "closed": closed is not None and not everyone_locked,
        "two_closes": len(closes) > 1,
        "locked": sum(bool(group["locks"]) for group in by.values()),
        "groups": checks,
        "shares": [
            {
                "from": event["from"],
                "other": event["body"]["other"],
                "what": event["body"]["what"],
                "note": event["body"]["note"],
            }
            for key in by
            for event in sorted(by[key]["shares"], key=lambda e: e["id"])
            if event["body"]["other"] != event["from"]
        ],
    }


def _group(claim: str, key: str, name: str, mine: dict, closed) -> dict:
    """One group: did it lock, did it open, and was it honest about it?"""
    locks, opens = list(mine["locks"].values()), list(mine["opens"].values())
    answer, problem = None, ""
    seals = {lock["body"]["seal"] for lock in locks}
    for event in sorted(opens, key=lambda e: e["id"]):
        body = event["body"]
        if seal(claim, key, body["answer"], body["nonce"]) in seals:
            answer = body["answer"]
    if len(seals) > 1:
        problem = "Locked two different answers."
    elif opens and not answer:
        problem = "Opened something else than it locked."
    elif (
        closed is not None
        and locks
        and not any(lock["id"] in closed for lock in locks)
    ):
        problem = "Locked after the check was closed, or was left out."
    return {
        "key": key,
        "name": name,
        "locked": bool(locks),
        "locked_at": min((lock["at"] for lock in locks), default=None),
        "opened": bool(opens),
        "answer": answer,
        "problem": problem,
        "counts": bool(answer) and not problem,
    }


# --- how independent are they? ------------------------------------------------
def plain(text: str) -> str:
    """ "Basil data, 2026" and "basil-data 2026" are the same thing."""
    text = unicodedata.normalize("NFKC", text).casefold()
    text = re.sub(r"^(https?://)?(dx\.)?doi\.org/|^doi:\s*", "", text.strip())
    return re.sub(r"[\W_]+", " ", text).strip()


def in_common(a: dict, b: dict) -> Dict[str, str]:
    """What two answers say they both used."""
    found = {}
    for what in ("data", "code", "model"):
        if plain(a[what]) and plain(a[what]) == plain(b[what]):
            found[what] = a[what]
    if a["data_hash"] and a["data_hash"] == b["data_hash"]:
        found["data"] = a["data"] + " (the same file)"
    for what in ("people", "funding"):
        theirs = {plain(item) for item in b[what]}
        both = [item for item in a[what] if plain(item) in theirs]
        if both:
            found[what] = ", ".join(both)
    return found


def links(state: dict) -> List[dict]:
    """Every pair that shares something, with the reasons."""
    counted = [group for group in state["groups"] if group["counts"]]
    found = []
    for a, b in itertools.combinations(counted, 2):
        shared = in_common(a["answer"], b["answer"])
        for share in state["shares"]:
            if {share["from"], share["other"]} == {a["key"], b["key"]}:
                shared.setdefault(share["what"], share["note"])
        if shared:
            apart = 1.0
            for what in shared:
                apart *= 1 - SHARED[what]
            found.append(
                {
                    "groups": [a["key"], b["key"]],
                    "shared": shared,
                    "dependence": round(1 - apart, 3),
                }
            )
    return found


def independent(keys: List[str], pairs: List[dict]) -> float:
    """How many fully independent checks these are worth. The "effective number"
    of Kish: k / (1 + (k - 1) * average dependence of two checks)."""
    k = len(keys)
    if k < 2:
        return float(k)
    total = sum(
        pair["dependence"]
        for pair in pairs
        if set(pair["groups"]) <= set(keys)
    )
    average = total / (k * (k - 1) / 2)
    return round(k / (1 + (k - 1) * average), 2)


def outcome(state: dict) -> dict:
    pairs = links(state)
    counted = [group for group in state["groups"] if group["counts"]]
    results = []
    for result in WORDS:
        keys = [g["key"] for g in counted if g["answer"]["result"] == result]
        if keys:
            results.append(
                {
                    "result": result,
                    "groups": keys,
                    "independent": independent(keys, pairs),
                }
            )
    return {
        "links": pairs,
        "results": sorted(results, key=lambda r: -r["independent"]),
        "independent": independent([g["key"] for g in counted], pairs),
        "waiting": [
            g["key"]
            for g in state["groups"]
            if g["locked"] and not g["opened"] and not g["problem"]
        ],
    }


# --- the proof, as a file -----------------------------------------------------
def bundle(events: List[dict]) -> dict:
    return {"asch": "blind-check", "v": 1, "events": events}


def read_bundle(data: Any) -> List[dict]:
    """The claim first, then the rest. Invalid if anything in it is wrong."""
    if (
        not isinstance(data, dict)
        or data.get("asch") != "blind-check"
        or not isinstance(data.get("events"), list)
        or len(data["events"]) > MOST_EVENTS
    ):
        raise Invalid("This isn't a blind check file from Asch.")
    events = [check(event) for event in data["events"]]
    return sorted(events, key=lambda e: e["type"] != "claim")
