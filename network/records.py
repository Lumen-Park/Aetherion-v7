"""
Research records: a piece of work with its authors, every version, reviews,
attempts to repeat it, and objections.

The status is never stored, it's worked out from what happened. Followers,
likes and job titles are not part of it.
"""

import json

from network.people import card, card_of, is_following
from network.rooms import is_open_for, joined, people_in
from network.rooms import row as room_row
from network.store import Problem, insert, new_id, notify, now

KINDS = ("finding", "paper", "dataset", "method", "thesis", "debate")
LICENCES = ("All rights reserved", "CC BY 4.0", "CC BY-SA 4.0", "CC0 1.0")
REVIEWS_NEEDED = 2


def link(record_id: str) -> str:
    return f"/network/records/{record_id}"


def author_ids(db, record_id: str) -> set:
    return {
        r["person"]
        for r in db.execute(
            "SELECT person FROM authors WHERE record = ?", (record_id,)
        )
    }


def find(db, record_id: str, person: str):
    """The record, if this person may see it."""
    record = db.execute(
        "SELECT * FROM records WHERE id = ?", (record_id,)
    ).fetchone()
    if record:
        if record["published_at"] or person in author_ids(db, record_id):
            return record
        if record["room"]:
            room = room_row(db, record["room"])
            member = person in {
                p["id"]
                for p in people_in(db, room["id"])
                if p["state"] == "joined"
            }
            if member and is_open_for(db, room, person):
                return record
    raise Problem(404, "That record isn't here.")


def written_by(db, record_id: str, person: str):
    record = find(db, record_id, person)
    if person not in author_ids(db, record_id):
        raise Problem(403, "Only the authors can do that.")
    return record


def published(db, record_id: str, person: str):
    """For things only outsiders do to published work."""
    record = find(db, record_id, person)
    if not record["published_at"]:
        raise Problem(409, "It isn't published yet.")
    if record["withdrawn_at"]:
        raise Problem(409, "It was withdrawn.")
    if person in author_ids(db, record_id):
        raise Problem(403, "You can't do this to your own work.")
    return record


def latest(db, record_id: str) -> int:
    return db.execute(
        "SELECT MAX(number) FROM revisions WHERE record = ?", (record_id,)
    ).fetchone()[0]


def status(db, record) -> str:
    """
    Reviews and attempts only count for the newest version. AI objections
    never count, and one open objection from a person is enough for disputed.
    """
    if not record["published_at"]:
        return "draft"
    if record["withdrawn_at"]:
        return "withdrawn"
    newest = latest(db, record["id"])

    def any_of(sql, *values):
        return db.execute(sql, (record["id"], *values)).fetchone()[0]

    if any_of(
        "SELECT COUNT(*) FROM objections WHERE record = ? "
        "AND person IS NOT NULL AND (outcome = 'open' "
        "OR (outcome = 'upheld' AND revision >= ?))",
        newest,
    ):
        return "disputed"
    if any_of(
        "SELECT COUNT(*) FROM attempts WHERE record = ? AND same = 1 "
        "AND revision = ?",
        newest,
    ):
        return "reproduced"
    reviews = any_of(
        "SELECT COUNT(*) FROM reviews WHERE record = ? AND revision = ?",
        newest,
    )
    if reviews >= REVIEWS_NEEDED:
        return "reviewed"
    if any_of(
        "SELECT COUNT(*) FROM objections WHERE record = ? "
        "AND outcome = 'upheld' AND revision < ?",
        newest,
    ):
        return "corrected"
    return "shared"


def summary(db, record) -> dict:
    authors = db.execute(
        "SELECT people.*, agreed FROM authors JOIN people ON id = person "
        "WHERE record = ? ORDER BY authors.rowid",
        (record["id"],),
    ).fetchall()
    return {
        "id": record["id"],
        "title": record["title"],
        "question": record["question"],
        "kind": record["kind"],
        "field": record["field"],
        "licence": record["licence"],
        "at": record["at"],
        "published_at": record["published_at"],
        "status": status(db, record),
        "authors": [{**card(a), "agreed": bool(a["agreed"])} for a in authors],
    }


def create(db, me: str, room_id, authors: list, work: dict) -> str:
    authors = {me, *authors}
    if room_id:
        room = joined(db, room_id, me)
        if not is_open_for(db, room, me):
            raise Problem(403, "Answer the question first.")
        inside = {
            p["id"]
            for p in people_in(db, room_id)
            if p["state"] == "joined"
        }
        if not authors <= inside:
            raise Problem(400, "Authors have to be in the room.")
    elif authors != {me}:
        raise Problem(400, "Open a room to write with other people.")
    record_id = new_id()
    insert(
        db,
        "records",
        id=record_id,
        room=room_id,
        at=now(),
        **{k: work[k] for k in ("kind", "title", "question")},
        **{k: work[k] for k in ("field", "licence")},
    )
    # whoever wrote it goes first
    for person in sorted(authors, key=lambda a: a != me):
        insert(db, "authors", record=record_id, person=person)
    _add_revision(db, me, record_id, 1, work["body"], work["evidence"], "")
    title = work["title"]
    notify(
        db,
        authors - {me},
        f"{card_of(db, me)['name']} named you as an author of {title}",
        link(record_id),
    )
    return record_id


def _add_revision(db, me, record_id, number, body, evidence, note):
    insert(
        db,
        "revisions",
        record=record_id,
        number=number,
        body=body,
        evidence=evidence,
        note=note,
        person=me,
        at=now(),
    )


def revise(db, me: str, record_id: str, body: str, evidence: str, note: str):
    record = written_by(db, record_id, me)
    if record["withdrawn_at"]:
        raise Problem(409, "It was withdrawn.")
    number = latest(db, record_id) + 1
    _add_revision(db, me, record_id, number, body, evidence, note)
    if not record["published_at"]:
        # they agreed to the old text, not to this one
        db.execute(
            "UPDATE authors SET agreed = 0 WHERE record = ?", (record_id,)
        )
    _tell(db, me, record, "changed")


def agree(db, me: str, record_id: str):
    """It's published once every author agreed."""
    record = written_by(db, record_id, me)
    if record["published_at"]:
        raise Problem(409, "It's already published.")
    db.execute(
        "UPDATE authors SET agreed = 1 WHERE record = ? AND person = ?",
        (record_id, me),
    )
    missing = db.execute(
        "SELECT COUNT(*) FROM authors WHERE record = ? AND agreed = 0",
        (record_id,),
    ).fetchone()[0]
    if missing:
        _tell(db, me, record, "wants to publish")
        return
    db.execute(
        "UPDATE records SET published_at = ?, published_revision = ? "
        "WHERE id = ?",
        (now(), latest(db, record_id), record_id),
    )
    followers = {
        r["person"]
        for author in author_ids(db, record_id)
        for r in db.execute(
            "SELECT person FROM follows WHERE target = ?", (author,)
        )
    }
    _tell(db, me, record, "published", extra=followers)


def remove_my_name(db, me: str, record_id: str):
    record = written_by(db, record_id, me)
    if len(author_ids(db, record_id)) == 1:
        raise Problem(409, "You're the only author.")
    if record["published_at"]:
        raise Problem(409, "It's already published. You can withdraw it.")
    db.execute(
        "DELETE FROM authors WHERE record = ? AND person = ?",
        (record_id, me),
    )


def withdraw(db, me: str, record_id: str, reason: str):
    record = written_by(db, record_id, me)
    if not record["published_at"] or record["withdrawn_at"]:
        raise Problem(409, "Only published work can be withdrawn.")
    db.execute(
        "UPDATE records SET withdrawn_at = ?, withdrawn_by = ?, "
        "withdrawn_reason = ? WHERE id = ?",
        (now(), me, reason, record_id),
    )
    _tell(db, me, record, "withdrew")


def object_to(db, me: str, record_id: str, reason: str):
    record = find(db, record_id, me)
    if record["published_at"]:
        published(db, record_id, me)
    insert(
        db,
        "objections",
        record=record_id,
        revision=latest(db, record_id),
        person=me,
        reason=reason,
        at=now(),
    )
    _tell(db, me, record, "objects to")


def _objection(db, me: str, objection_id: int):
    objection = db.execute(
        "SELECT * FROM objections WHERE id = ?", (objection_id,)
    ).fetchone()
    if not objection:
        raise Problem(404, "That objection isn't here.")
    return objection, find(db, objection["record"], me)


def reply(db, me: str, objection_id: int, text: str):
    objection, record = _objection(db, me, objection_id)
    insert(
        db, "replies", objection=objection_id, person=me, text=text, at=now()
    )
    extra = {objection["person"]} - {None}
    _tell(db, me, record, "replied to an objection to", extra=extra)


def close(db, me: str, objection_id: int, outcome: str):
    """
    Nobody can win by closing an objection themselves. An author can only
    admit it's right. Only the person who raised it can say it's answered.
    An AI can't say that, so for those it's anyone who isn't an author.
    """
    objection, record = _objection(db, me, objection_id)
    if objection["outcome"] != "open":
        raise Problem(409, "It's already closed.")
    is_author = me in author_ids(db, record["id"])
    if outcome == "upheld":
        if not is_author:
            raise Problem(403, "Only an author can accept an objection.")
    else:
        if objection["judge"]:
            allowed = not is_author
        else:
            allowed = objection["person"] == me
        if not allowed:
            who = "someone who isn't an author"
            if objection["person"]:
                who = "the person who raised it"
            raise Problem(403, f"Only {who} can say it's answered.")
        answered = db.execute(
            "SELECT 1 FROM replies WHERE objection = ? LIMIT 1",
            (objection_id,),
        ).fetchone()
        if not answered:
            raise Problem(409, "Nobody replied to it yet.")
    db.execute(
        "UPDATE objections SET outcome = ?, closed_by = ?, closed_at = ? "
        "WHERE id = ?",
        (outcome, me, now(), objection_id),
    )
    what = "accepted an objection to"
    if outcome == "answered":
        what = "closed an objection as answered on"
    extra = {objection["person"]} - {None}
    _tell(db, me, record, what, extra=extra)


def review(db, me: str, record_id: str, text: str):
    record = published(db, record_id, me)
    if record["room"] and me in {
        p["id"] for p in people_in(db, record["room"])
    }:
        raise Problem(403, "You were in the room, so you're not an outsider.")
    number = latest(db, record_id)
    if db.execute(
        "SELECT 1 FROM reviews WHERE record = ? AND revision = ? "
        "AND person = ?",
        (record_id, number, me),
    ).fetchone():
        raise Problem(409, "You already reviewed this version.")
    insert(
        db,
        "reviews",
        record=record_id,
        revision=number,
        person=me,
        text=text,
        at=now(),
    )
    _tell(db, me, record, "reviewed")


def mark_useful(db, me: str, review_id: int):
    row = db.execute(
        "SELECT * FROM reviews WHERE id = ?", (review_id,)
    ).fetchone()
    if not row:
        raise Problem(404, "That review isn't here.")
    find(db, row["record"], me)
    if row["person"] == me:
        raise Problem(403, "It's your own review.")
    db.execute(
        "INSERT OR IGNORE INTO useful (review, person) VALUES (?, ?)",
        (review_id, me),
    )


def attempt(
    db, me: str, record_id: str, same: bool, evidence: str, text: str
):
    record = published(db, record_id, me)
    insert(
        db,
        "attempts",
        record=record_id,
        revision=latest(db, record_id),
        person=me,
        same=same,
        link=evidence,
        text=text,
        at=now(),
    )
    _tell(db, me, record, "tried to repeat")


def keep(db, me: str, record_id: str, on: bool):
    """Your library."""
    find(db, record_id, me)
    if on:
        db.execute(
            "INSERT OR IGNORE INTO saved (person, record, at) "
            "VALUES (?, ?, ?)",
            (me, record_id, now()),
        )
    else:
        db.execute(
            "DELETE FROM saved WHERE person = ? AND record = ?",
            (me, record_id),
        )


def _tell(db, me: str, record, what: str, extra=()):
    people = author_ids(db, record["id"]) | set(extra)
    name = card_of(db, me)["name"]
    notify(
        db,
        people - {me},
        f"{name} {what} {record['title']}",
        link(record["id"]),
    )


def _visible(record, item, is_author: bool) -> bool:
    """
    Drafts from before publishing stay private. Objections are kept, so those
    do come along. The form says so.
    """
    if is_author or not record["published_at"] or "outcome" in item.keys():
        return True
    number = item["number" if "number" in item.keys() else "revision"]
    return number >= record["published_revision"]


def detail(db, me: str, record_id: str) -> dict:
    record = find(db, record_id, me)
    is_author = me in author_ids(db, record_id)

    def rows(table, order):
        found = db.execute(
            f"SELECT * FROM {table} WHERE record = ? "  # nosec B608
            f"ORDER BY {order}",
            (record_id,),
        ).fetchall()
        return [r for r in found if _visible(record, r, is_author)]

    def named(row, *keys):
        result = {k: row[k] for k in keys}
        result["person"] = row["person"] and card_of(db, row["person"])
        return result

    objections = []
    for row in rows("objections", "id"):
        item = named(
            row, "id", "revision", "judge", "reason", "at", "outcome"
        )
        item["mine"] = row["person"] == me
        item["closed_by"] = row["closed_by"] and card_of(db, row["closed_by"])
        item["replies"] = [
            named(r, "text", "at")
            for r in db.execute(
                "SELECT * FROM replies WHERE objection = ? ORDER BY id",
                (row["id"],),
            )
        ]
        objections.append(item)
    reviews = []
    for row in rows("reviews", "id"):
        item = named(row, "id", "revision", "text", "at")
        marks = {
            r["person"]
            for r in db.execute(
                "SELECT person FROM useful WHERE review = ?", (row["id"],)
            )
        }
        item.update(useful=len(marks), i_found_useful=me in marks)
        item["mine"] = row["person"] == me
        reviews.append(item)
    room = record["room"] and room_row(db, record["room"])
    in_room = bool(room) and me in {
        p["id"] for p in people_in(db, room["id"])
    }
    return {
        **summary(db, record),
        "i_am_author": is_author,
        "revisions": [
            named(r, "number", "body", "evidence", "note", "at")
            for r in rows("revisions", "number DESC")
        ],
        "objections": objections,
        "reviews": reviews,
        "attempts": [
            {**named(r, "revision", "link", "text", "at"), "same": r["same"]}
            for r in rows("attempts", "id")
        ],
        "votes": [dict(r) for r in rows("votes", "revision DESC, at")],
        "judges_error": record["judges_error"] if is_author else "",
        "withdrawn_at": record["withdrawn_at"],
        "withdrawn_reason": record["withdrawn_reason"],
        "withdrawn_by": record["withdrawn_by"]
        and card_of(db, record["withdrawn_by"]),
        # don't tell outsiders which private room it came from
        "room": {"id": room["id"], "title": room["title"]}
        if room and (in_room or room["kind"] == "public")
        else None,
        "was_in_room": in_room,
        "saved": bool(
            db.execute(
                "SELECT 1 FROM saved WHERE person = ? AND record = ?",
                (me, record_id),
            ).fetchone()
        ),
    }


def _summaries(db, where: str, *values) -> list:
    rows = db.execute(
        f"SELECT * FROM records {where} LIMIT 200", values  # nosec B608
    )
    return [summary(db, r) for r in rows.fetchall()]


def of_person(db, person: str) -> list:
    return _summaries(
        db,
        "WHERE published_at IS NOT NULL AND id IN "
        "(SELECT record FROM authors WHERE person = ?) "
        "ORDER BY published_at DESC",
        person,
    )


def of_room(db, room_id: str) -> list:
    """Call it only when the room is open for them."""
    return _summaries(db, "WHERE room = ? ORDER BY at DESC", room_id)


def mine(db, me: str) -> dict:
    return {
        "written": _summaries(
            db,
            "WHERE id IN (SELECT record FROM authors WHERE person = ?) "
            "ORDER BY at DESC",
            me,
        ),
        "saved": [
            summary(db, find(db, r["record"], me))
            for r in db.execute(
                "SELECT record FROM saved JOIN records ON id = record "
                "WHERE person = ? AND published_at IS NOT NULL "
                "ORDER BY saved.at DESC",
                (me,),
            ).fetchall()
        ],
    }


def feed(db, me, following: bool) -> list:
    """What happened in public, newest first. Nothing is ranked."""
    fields = {f.casefold() for f in json.loads(me["follows"])}

    def wanted(person, field, authors=()):
        people = {person, *authors} - {None}
        return (
            not following
            or field.casefold() in fields
            or any(is_following(db, me["id"], p) for p in people)
        )

    events = []
    public = {
        r["id"]: r
        for r in db.execute(
            "SELECT * FROM records WHERE published_at IS NOT NULL"
        )
    }
    for record in public.values():
        events.append(("published", record["published_at"], None, record, ""))
    for what, sql in (
        (
            "objected",
            "SELECT record, person, at, reason AS text, revision "
            "FROM objections WHERE person IS NOT NULL",
        ),
        ("reviewed", "SELECT record, person, at, text, revision FROM reviews"),
        (
            "repeated",
            "SELECT record, person, at, text, revision FROM attempts",
        ),
        (
            "revised",
            "SELECT record, person, at, note AS text, number AS revision "
            "FROM revisions",
        ),
    ):
        for row in db.execute(sql):
            record = public.get(row["record"])
            # nothing from before it was published
            if record and row["at"] > record["published_at"]:
                events.append(
                    (what, row["at"], row["person"], record, row["text"])
                )
    for room in db.execute("SELECT * FROM rooms WHERE kind = 'public'"):
        events.append(
            ("opened", room["at"], room["opened_by"], room, room["question"])
        )
    events.sort(key=lambda event: event[1], reverse=True)

    result = []
    for what, at, person, about, text in events:
        is_room = what == "opened"
        authors = [] if is_room else author_ids(db, about["id"])
        if not wanted(person, about["field"], authors):
            continue
        result.append(
            {
                "what": what,
                "at": at,
                "person": person and card_of(db, person),
                "text": text[:400],
                "room": {k: about[k] for k in ("id", "title", "field")}
                if is_room
                else None,
                "record": None if is_room else summary(db, about),
            }
        )
        if len(result) == 50:
            break
    return result
