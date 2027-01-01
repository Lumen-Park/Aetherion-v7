"""
Rooms. If a room has a question, you answer it before you see what the others
said. After that the chat and the drafts open up for you.
"""

from network.people import card, card_of, get
from network.store import Problem, insert, new_id, notify, now

# how many people fit in
SIZES = {"solo": 1, "group": 5, "invited": 50, "public": None}


def link(room_id: str) -> str:
    return f"/network/rooms/{room_id}"


def row(db, room_id: str):
    return db.execute(
        "SELECT * FROM rooms WHERE id = ?", (room_id,)
    ).fetchone()


def state(db, room_id: str, person: str):
    """'invited', 'joined' or None."""
    member = db.execute(
        "SELECT state FROM members WHERE room = ? AND person = ?",
        (room_id, person),
    ).fetchone()
    return member["state"] if member else None


def find(db, room_id: str, person: str):
    """The room, if this person may know about it."""
    room = row(db, room_id)
    if not room or (
        room["kind"] != "public" and not state(db, room_id, person)
    ):
        # same answer for both, so nobody can find out which rooms exist
        raise Problem(404, "That room isn't here.")
    return room


def joined(db, room_id: str, person: str):
    room = find(db, room_id, person)
    if state(db, room_id, person) != "joined":
        raise Problem(403, "Join the room first.")
    return room


def _has(db, table: str, room_id: str, person: str) -> bool:
    return bool(
        db.execute(
            f"SELECT 1 FROM {table} WHERE room = ? "  # nosec B608
            "AND person = ?",
            (room_id, person),
        ).fetchone()
    )


def is_open_for(db, room, person: str) -> bool:
    """May this person see the answers, the chat and the drafts?"""
    if room["kind"] != "public" and state(db, room["id"], person) != "joined":
        return False
    return (
        not room["question"]
        or _has(db, "answers", room["id"], person)
        or _has(db, "readers", room["id"], person)
    )


def inside(db, room_id: str, person: str):
    room = joined(db, room_id, person)
    if not is_open_for(db, room, person):
        raise Problem(403, "Answer the question first.")
    return room


def people_in(db, room_id: str) -> list:
    return db.execute(
        "SELECT people.*, members.state FROM members "
        "JOIN people ON people.id = person WHERE room = ? ORDER BY at",
        (room_id,),
    ).fetchall()


def summary(db, room, person: str) -> dict:
    """The card you see before you go in."""
    people = people_in(db, room["id"])
    return {
        "id": room["id"],
        "kind": room["kind"],
        "title": room["title"],
        "question": room["question"],
        "field": room["field"],
        "at": room["at"],
        "opened_by": card_of(db, room["opened_by"]),
        "people": [card(p) for p in people if p["state"] == "joined"],
        "size": SIZES[room["kind"]],
        "my_state": state(db, room["id"], person),
    }


def listing(db, person: str) -> dict:
    rows = db.execute("SELECT * FROM rooms ORDER BY at DESC").fetchall()
    mine, public = [], []
    for room in rows:
        if state(db, room["id"], person):
            mine.append(summary(db, room, person))
        elif room["kind"] == "public" and len(public) < 100:
            public.append(summary(db, room, person))
    return {"mine": mine, "public": public}


def create(db, me, kind, title, question, field, invite) -> dict:
    if kind == "solo" and invite:
        raise Problem(400, "A solo room is only for you.")
    room_id = new_id()
    insert(
        db,
        "rooms",
        id=room_id,
        kind=kind,
        title=title,
        question=question,
        field=field,
        opened_by=me["id"],
        at=now(),
    )
    insert(
        db,
        "members",
        room=room_id,
        person=me["id"],
        state="joined",
        at=now(),
    )
    for person in invite:
        add(db, me, room_id, person)
    return summary(db, row(db, room_id), me["id"])


def add(db, me, room_id: str, person: str):
    """Invite someone."""
    room = joined(db, room_id, me["id"])
    if room["kind"] == "invited" and room["opened_by"] != me["id"]:
        raise Problem(403, "Only the person who opened it can invite.")
    if get(db, person)["owner"] is None:
        raise Problem(400, "They left the network.")
    if state(db, room_id, person):
        raise Problem(409, "They're already in or invited.")
    size = SIZES[room["kind"]]
    if size and len(people_in(db, room_id)) >= size:
        raise Problem(409, f"This kind of room fits {size}.")
    insert(
        db, "members", room=room_id, person=person, state="invited", at=now()
    )
    notify(
        db,
        [person],
        f"{me['name']} invited you to {room['title']}",
        link(room_id),
    )


def join(db, me: str, room_id: str):
    find(db, room_id, me)
    db.execute(
        "INSERT INTO members (room, person, state, at) "
        "VALUES (?, ?, 'joined', ?) "
        "ON CONFLICT (room, person) DO UPDATE SET state = 'joined'",
        (room_id, me, now()),
    )


def leave(db, me: str, room_id: str):
    find(db, room_id, me)
    db.execute(
        "DELETE FROM members WHERE room = ? AND person = ?", (room_id, me)
    )


def read_first(db, me: str, room_id: str):
    """Look at the answers without giving one. It can't be undone."""
    room = find(db, room_id, me)
    if room["kind"] != "public":
        joined(db, room_id, me)
    if not is_open_for(db, room, me):
        insert(db, "readers", room=room_id, person=me)


def answer(db, me, room_id: str, text: str, sure: int):
    room = joined(db, room_id, me["id"])
    if not room["question"]:
        raise Problem(400, "This room has no question.")
    if _has(db, "answers", room_id, me["id"]):
        raise Problem(409, "You already answered. Change your mind instead.")
    insert(
        db,
        "answers",
        room=room_id,
        person=me["id"],
        text=text,
        sure=sure,
        blind=not _has(db, "readers", room_id, me["id"]),
        at=now(),
    )
    _tell(db, me, room, "answered in")


def change(db, me, room_id: str, text: str, reason: str):
    room = inside(db, room_id, me["id"])
    if not _has(db, "answers", room_id, me["id"]):
        raise Problem(400, "You have no answer to change yet.")
    insert(
        db,
        "changes",
        room=room_id,
        person=me["id"],
        text=text,
        reason=reason,
        at=now(),
    )
    _tell(db, me, room, "changed their answer in")


def say(db, me, room_id: str, text: str):
    room = inside(db, room_id, me["id"])
    insert(
        db, "messages", room=room_id, person=me["id"], text=text, at=now()
    )
    _tell(db, me, room, "wrote in", once=True)


def hide(db, me: str, room_id: str, message: int, reason: str):
    """
    Whoever opened a room can take a message away, but the room keeps
    showing that it happened, who did it and why.
    """
    room = inside(db, room_id, me)
    if room["opened_by"] != me:
        raise Problem(403, "Only the person who opened it can do that.")
    done = db.execute(
        "UPDATE messages SET hidden_by = ?, hidden_reason = ? "
        "WHERE id = ? AND room = ? AND hidden_by IS NULL",
        (me, reason, message, room_id),
    )
    if not done.rowcount:
        raise Problem(404, "That message isn't here.")


def _tell(db, me, room, what: str, once: bool = False):
    people = {
        p["id"]
        for p in people_in(db, room["id"])
        if p["state"] == "joined" and p["id"] != me["id"]
    }
    if once:  # a busy chat shouldn't fill the list
        people -= {
            r["person"]
            for r in db.execute(
                "SELECT person FROM notices WHERE link = ? AND read = 0",
                (link(room["id"]),),
            )
        }
    notify(
        db, people, f"{me['name']} {what} {room['title']}", link(room["id"])
    )


def detail(db, me: str, room_id: str) -> dict:
    room = find(db, room_id, me)
    opened = is_open_for(db, room, me)
    result = {
        **summary(db, room, me),
        "open": opened,
        "invited": [
            card(p) for p in people_in(db, room_id) if p["state"] == "invited"
        ],
        # who answered is fine to know, what they said isn't
        "answered": [
            r["person"]
            for r in db.execute(
                "SELECT person FROM answers WHERE room = ?", (room_id,)
            )
        ],
        "i_opened_it": room["opened_by"] == me,
    }
    if not opened:
        return result
    changes = [
        dict(r)
        for r in db.execute(
            "SELECT * FROM changes WHERE room = ? ORDER BY id", (room_id,)
        )
    ]
    result["answers"] = [
        {
            "person": card_of(db, r["person"]),
            "text": r["text"],
            "sure": r["sure"],
            "blind": bool(r["blind"]),
            "at": r["at"],
            "changes": [
                {k: c[k] for k in ("text", "reason", "at")}
                for c in changes
                if c["person"] == r["person"]
            ],
        }
        for r in db.execute(
            "SELECT * FROM answers WHERE room = ? ORDER BY at", (room_id,)
        )
    ]
    messages = db.execute(
        "SELECT * FROM messages WHERE room = ? ORDER BY id DESC LIMIT 300",
        (room_id,),
    ).fetchall()
    result["messages"] = [
        {
            "id": m["id"],
            "person": card_of(db, m["person"]),
            "text": "" if m["hidden_by"] else m["text"],
            "at": m["at"],
            "hidden_by": m["hidden_by"] and card_of(db, m["hidden_by"]),
            "hidden_reason": m["hidden_reason"],
        }
        for m in reversed(messages)
    ]
    return result
