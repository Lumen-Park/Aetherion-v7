"""Profiles, following, medals and notices."""

import json

from network.store import Problem, insert, new_id, notify, now

# what someone can hide on their profile (the name always shows)
HIDEABLE = (
    "position",
    "institution",
    "department",
    "country",
    "bio",
    "link",
    "fields",
)
FORMER = "Former member"


def find(db, owner: str):
    return db.execute(
        "SELECT * FROM people WHERE owner = ?", (owner,)
    ).fetchone()


def get(db, person_id: str):
    person = db.execute(
        "SELECT * FROM people WHERE id = ?", (person_id,)
    ).fetchone()
    if not person:
        raise Problem(404, "That person isn't here.")
    return person


def save(db, owner: str, profile: dict):
    profile = {
        **profile,
        "fields": json.dumps(profile["fields"]),
        "hidden": json.dumps(profile["hidden"]),
        "follows": json.dumps(profile["follows"]),
    }
    person = find(db, owner)
    if person:
        names = ", ".join(f"{name} = ?" for name in profile)
        db.execute(
            f"UPDATE people SET {names} WHERE id = ?",  # nosec B608
            (*profile.values(), person["id"]),
        )
    else:
        insert(
            db,
            "people",
            id=new_id(),
            owner=owner,
            joined_at=now(),
            **profile,
        )
    return find(db, owner)


def mine(person) -> dict:
    """Your own profile with everything in it, for the edit form."""
    result = {k: person[k] for k in ("id", "name", "listed", "joined_at")}
    result.update({name: person[name] for name in HIDEABLE})
    for name in ("fields", "hidden", "follows"):
        result[name] = json.loads(person[name])
    return result


def card(person) -> dict:
    """What others see. Hidden things are left out, not blanked."""
    full = mine(person)
    result = {
        "id": full["id"],
        "name": full["name"],
        "joined_at": full["joined_at"],
        "left": person["owner"] is None,
    }
    for name in HIDEABLE:
        if name not in full["hidden"] and full[name]:
            result[name] = full[name]
    return result


def card_of(db, person_id: str) -> dict:
    return card(get(db, person_id))


def count(db, sql: str, *values) -> int:
    return db.execute(sql, values).fetchone()[0]


PUBLISHED = "SELECT id FROM records WHERE published_at IS NOT NULL"
WRITTEN = "SELECT record FROM authors WHERE person = ?"


def track_record(db, me: str) -> dict:
    """Plain counts, only from public work. There is no total score."""
    objections = (
        "SELECT COUNT(*) FROM objections WHERE person = ? "
        f"AND record IN ({PUBLISHED}) AND record NOT IN ({WRITTEN})"
    )
    return {
        "records": count(
            db,
            f"SELECT COUNT(*) FROM ({WRITTEN}) WHERE record IN ({PUBLISHED})",
            me,
        ),
        "reviews": count(
            db, "SELECT COUNT(*) FROM reviews WHERE person = ?", me
        ),
        "objections": count(db, objections, me, me),
        "objections_upheld": count(
            db, objections + " AND outcome = 'upheld'", me, me
        ),
        "attempts": count(
            db, "SELECT COUNT(*) FROM attempts WHERE person = ?", me
        ),
        "corrected": count(
            db,
            f"SELECT COUNT(*) FROM objections o WHERE record IN ({WRITTEN}) "
            f"AND record IN ({PUBLISHED}) AND outcome = 'upheld' AND EXISTS "
            "(SELECT 1 FROM revisions r WHERE r.record = o.record "
            "AND r.number > o.revision)",
            me,
        ),
    }


def medals(db, me: str) -> list:
    """Medals are for how you work, not for how much you post."""
    won = []
    if count(
        db,
        "SELECT COUNT(*) FROM changes JOIN rooms ON rooms.id = room "
        "WHERE person = ? AND kind = 'public'",
        me,
    ):
        won.append("changed_my_mind")
    if count(
        db, "SELECT COUNT(*) FROM attempts WHERE person = ? AND same = 1", me
    ):
        won.append("reproduced")
    # an author and somebody else both have to find the review useful
    if count(
        db,
        "SELECT COUNT(*) FROM reviews r WHERE person = ? AND EXISTS "
        "(SELECT 1 FROM useful u JOIN authors a ON a.person = u.person "
        "WHERE u.review = r.id AND a.record = r.record) AND EXISTS "
        "(SELECT 1 FROM useful u WHERE u.review = r.id AND u.person NOT IN "
        "(SELECT person FROM authors WHERE record = r.record))",
        me,
    ):
        won.append("careful_reviewer")
    for row in db.execute(
        f"{PUBLISHED} AND withdrawn_at IS NULL AND id IN ({WRITTEN})", (me,)
    ):
        team = db.execute(
            "SELECT people.* FROM authors JOIN people ON id = person "
            "WHERE record = ?",
            (row["id"],),
        )
        countries = {card(p).get("country", "").casefold() for p in team}
        if len(countries - {""}) > 1:
            won.append("bridge")
            break
    return won


def profile(db, person_id: str, viewer: str) -> dict:
    person = get(db, person_id)
    return {
        **card(person),
        "track_record": track_record(db, person_id),
        "medals": medals(db, person_id),
        "followers": count(
            db, "SELECT COUNT(*) FROM follows WHERE target = ?", person_id
        ),
        "following": is_following(db, viewer, person_id),
        "me": viewer == person_id,
    }


def is_following(db, me: str, target: str) -> bool:
    return bool(
        db.execute(
            "SELECT 1 FROM follows WHERE person = ? AND target = ?",
            (me, target),
        ).fetchone()
    )


def directory(db, me: str, search: str = "") -> list:
    words = search.casefold().split()
    found = []
    for person in db.execute(
        "SELECT * FROM people WHERE listed = 1 AND owner IS NOT NULL "
        "ORDER BY name COLLATE NOCASE"
    ):
        shown = card(person)
        # only search what's visible, or hidden things could be guessed
        text = " ".join(
            " ".join(v) if isinstance(v, list) else str(v)
            for k, v in shown.items()
            if k not in ("id", "joined_at", "left")
        ).casefold()
        if all(word in text for word in words):
            shown["following"] = is_following(db, me, person["id"])
            shown["me"] = person["id"] == me
            found.append(shown)
    return found[:200]


def follow(db, me, target: str, on: bool):
    other = get(db, target)
    if target == me["id"] or other["owner"] is None:
        raise Problem(400, "You can't follow this profile.")
    if not on:
        db.execute(
            "DELETE FROM follows WHERE person = ? AND target = ?",
            (me["id"], target),
        )
    elif not is_following(db, me["id"], target):
        insert(db, "follows", person=me["id"], target=target)
        notify(
            db,
            [target],
            f"{me['name']} follows you",
            f"/network/people/{me['id']}",
        )


def notices(db, me: str) -> list:
    rows = db.execute(
        "SELECT id, text, link, at, read FROM notices WHERE person = ? "
        "ORDER BY id DESC LIMIT 60",
        (me,),
    )
    return [dict(row) for row in rows]


def unread(db, me: str) -> int:
    return count(
        db, "SELECT COUNT(*) FROM notices WHERE person = ? AND read = 0", me
    )


def export(db, me) -> dict:
    """Everything you made here, so you can take it somewhere else."""
    me_id = me["id"]

    def rows(sql):
        return [dict(row) for row in db.execute(sql, (me_id,))]

    return {
        "profile": mine(me),
        "answers": rows("SELECT * FROM answers WHERE person = ?"),
        "changed_answers": rows("SELECT * FROM changes WHERE person = ?"),
        "messages": rows(
            "SELECT id, room, text, at FROM messages WHERE person = ?"
        ),
        "records": rows(f"SELECT * FROM records WHERE id IN ({WRITTEN})"),
        "revisions": rows(
            f"SELECT * FROM revisions WHERE record IN ({WRITTEN})"
        ),
        "objections": rows("SELECT * FROM objections WHERE person = ?"),
        "replies": rows("SELECT * FROM replies WHERE person = ?"),
        "reviews": rows("SELECT * FROM reviews WHERE person = ?"),
        "attempts": rows("SELECT * FROM attempts WHERE person = ?"),
        "college_reviews": rows(
            "SELECT * FROM college_reviews WHERE owner = ?"
        ),
        "college_checks": rows(
            "SELECT review, college, holds_up, text, objection, done_at "
            "FROM college_places WHERE person = ?"
        ),
        "college_summaries": rows(
            "SELECT id AS review, title, agree, disagree "
            "FROM college_reviews WHERE president = ? AND agree != ''"
        ),
        "saved": rows("SELECT record, at FROM saved WHERE person = ?"),
    }


def leave(db, me: str):
    """
    Take your name and profile off the network. What you wrote stays under
    "Former member", because other people answered it. Things only you could
    see are wiped.
    """
    solo = "SELECT id FROM rooms WHERE kind = 'solo' AND opened_by = ?"
    for table in ("answers", "changes", "messages"):
        db.execute(
            f"UPDATE {table} SET text = '' "  # nosec B608
            f"WHERE room IN ({solo})",
            (me,),
        )
    db.execute(
        "UPDATE revisions SET body = '', evidence = '', note = '' "
        f"WHERE record IN ({WRITTEN}) AND record IN (SELECT id FROM records "
        "WHERE published_at IS NULL AND "
        "(SELECT COUNT(*) FROM authors WHERE record = id) = 1)",
        (me,),
    )
    db.execute("DELETE FROM follows WHERE person = ? OR target = ?", (me, me))
    for table in ("notices", "saved", "members"):
        db.execute(
            f"DELETE FROM {table} WHERE person = ?", (me,)  # nosec B608
        )
    db.execute(
        "UPDATE people SET owner = NULL, name = ?, position = '', "
        "institution = '', department = '', country = '', bio = '', "
        "link = '', fields = '[]', hidden = '[]', follows = '[]', listed = 0 "
        "WHERE id = ?",
        (FORMER, me),
    )
