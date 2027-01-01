"""
College reviews: three people per college check some work, a president sums
it up, the clerk writes everything down, the seven judges answer the
objections and vote, and the owner decides.

An objection never blocks the work and nobody can take it out. The judges
have to answer it before the owner can decide.
"""

import hashlib
import json
import re

from core.judge_models import PASSED
from institution.registry import CATALOG
from network import people
from network.records import author_ids
from network.store import Problem, insert, new_id, notify, now

PLACES = 3
COLLEGES = sorted({agent.college for agent in CATALOG.values()})
JUDGES = 7
DECISIONS = ("accepted", "changes", "rejected")
ENDED = (*DECISIONS, "stopped")
# in every second text, so they say nothing about the topic
COMMON = {"with", "from", "using", "this", "that", "analys", "general"}


def link(review_id: str) -> str:
    return f"/network/colleges/{review_id}"


# --- choosing colleges and people ------------------------------------------
def stems(text: str) -> set:
    """First letters of each word, so "statistics" matches "statistical"."""
    words = re.findall(r"[a-z]{4,}", text.lower())
    return {word[:6] for word in words} - COMMON


TOPICS = {
    college: stems(
        " ".join(
            f"{agent.college} {agent.expertise}"
            for agent in CATALOG.values()
            if agent.college == college
        )
    )
    for college in COLLEGES
}


def suggest(text: str, parts=()) -> list:
    """Colleges whose agents worked on it, then the ones that fit the text."""
    worked = [part["college"] for part in parts]
    words = stems(text)
    fit = {name: len(words & TOPICS[name]) for name in COLLEGES}
    best = sorted((n for n in COLLEGES if fit[n]), key=lambda n: -fit[n])
    return list(dict.fromkeys(worked + best))[:3] or ["Advanced Research"]


def suggest_people(db, colleges, without: set) -> dict:
    """Up to three people per college who say they know the field."""
    everyone = [
        person
        for person in people.directory(db, "")
        if person["id"] not in without
    ]
    used, result = set(), {}
    for college in colleges:

        def fit(person):
            known = person.get("fields", []) + [person.get("department", "")]
            return len(stems(" ".join(known)) & TOPICS[college])

        free = [p for p in everyone if p["id"] not in used and fit(p)]
        result[college] = sorted(free, key=fit, reverse=True)[:PLACES]
        used.update(person["id"] for person in result[college])
    return result


# --- the clerk's log -------------------------------------------------------
def line_hash(before: str, person, text: str, at: float) -> str:
    line = json.dumps([before, person, text, at])
    return hashlib.sha256(line.encode()).hexdigest()


def log_rows(db, review_id: str):
    return db.execute(
        "SELECT * FROM college_log WHERE review = ? ORDER BY id", (review_id,)
    ).fetchall()


def write_down(db, review_id: str, text: str, person=None):
    # no names in here, or they would stay after someone leaves
    rows = log_rows(db, review_id)
    at = now()
    insert(
        db,
        "college_log",
        review=review_id,
        person=person,
        text=text,
        at=at,
        hash=line_hash(rows[-1]["hash"] if rows else "", person, text, at),
    )


def is_intact(rows) -> bool:
    before = ""
    for row in rows:
        if row["hash"] != line_hash(
            before, row["person"], row["text"], row["at"]
        ):
            return False
        before = row["hash"]
    return True


# --- finding things --------------------------------------------------------
def places_of(db, review_id: str):
    return db.execute(
        "SELECT * FROM college_places WHERE review = ? ORDER BY id",
        (review_id,),
    ).fetchall()


def parts_of(db, review_id: str):
    return db.execute(
        "SELECT agent, college, text FROM college_parts WHERE review = ?",
        (review_id,),
    ).fetchall()


def row(db, review_id: str):
    return db.execute(
        "SELECT * FROM college_reviews WHERE id = ?", (review_id,)
    ).fetchone()


def find(db, review_id: str, me: str):
    """The review, if you're part of it."""
    review = row(db, review_id)
    if review and (
        me in (review["owner"], review["president"])
        or any(p["person"] == me for p in places_of(db, review_id))
    ):
        return review
    raise Problem(404, "That review isn't here.")


def owned(db, review_id: str, me: str, *stages):
    review = find(db, review_id, me)
    if review["owner"] != me:
        raise Problem(403, "Only the person who started it can do that.")
    return at_stage(review, *stages)


def at_stage(review, *stages):
    if stages and review["stage"] not in stages:
        raise Problem(409, "This review is at another step now.")
    return review


def is_open(place) -> bool:
    return not place["done_at"] and not place["skipped"]


def is_empty(place) -> bool:
    return is_open(place) and not place["person"]


def update(db, review_id: str, **values):
    names = ", ".join(f"{name} = ?" for name in values)
    db.execute(
        f"UPDATE college_reviews SET {names} WHERE id = ?",  # nosec B608
        (*values.values(), review_id),
    )


# --- starting --------------------------------------------------------------
def can_check(db, review, person: str):
    """
    Nobody checks their own work, the president stays out of it, and one
    person only gets one place, or their opinion would count twice.
    """
    someone = people.get(db, person)
    if someone["owner"] is None:
        raise Problem(404, "That person left the network.")
    if any(place["person"] == person for place in places_of(db, review["id"])):
        raise Problem(400, f"{someone['name']} already has a place in it.")
    if person == review["owner"]:
        raise Problem(400, "You can't check your own work.")
    if person == review["president"]:
        raise Problem(400, "The president can't be a reviewer too.")
    if review["record"] and person in author_ids(db, review["record"]):
        raise Problem(400, "An author can't check their own work.")


def invite(db, review, college: str, person: str):
    notify(
        db,
        [person],
        f"Your check is needed for {college}: {review['title']}",
        link(review["id"]),
    )


def create(db, me, work: dict, colleges: list, president=None) -> dict:
    names = [college["name"] for college in colleges]
    if len(set(names)) != len(names):
        raise Problem(400, "You picked a college twice.")
    president = president or me["id"]
    if people.get(db, president)["owner"] is None:
        raise Problem(404, "That person left the network.")
    review_id = new_id()
    insert(
        db,
        "college_reviews",
        id=review_id,
        owner=me["id"],
        president=president,
        title=work["title"],
        question=work["question"],
        body=work["body"],
        colleges=json.dumps(names),
        record=work.get("record"),
        stage="checking",
        at=now(),
    )
    review = row(db, review_id)
    write_down(db, review_id, "started the review", me["id"])
    for part in work.get("parts", []):
        insert(db, "college_parts", review=review_id, **part)
    for college in colleges:
        chosen = college["people"]
        for person in chosen + [None] * (PLACES - len(chosen)):
            if person:
                can_check(db, review, person)
                invite(db, review, college["name"], person)
            insert(
                db,
                "college_places",
                review=review_id,
                college=college["name"],
                person=person,
            )
    if president != me["id"]:
        notify(
            db,
            [president],
            f"You're the president of a review: {work['title']}",
            link(review_id),
        )
    return {"id": review_id}


# --- checking --------------------------------------------------------------
def my_place(db, review_id: str, me: str, college: str):
    for place in places_of(db, review_id):
        if place["person"] == me and place["college"] == college:
            if not is_open(place):
                raise Problem(409, "This check is already closed.")
            return place
    raise Problem(403, "You don't have a place in that college.")


def save_check(
    db, place, holds_up: str, text: str, objection: str, model=None
):
    if holds_up == "no" and not objection:
        raise Problem(400, "Say what is wrong with it, as an objection.")
    db.execute(
        "UPDATE college_places SET holds_up = ?, text = ?, objection = ?, "
        "model = ?, done_at = ? WHERE id = ?",
        (holds_up, text, objection, model, now(), place["id"]),
    )
    who = f"An AI reviewer ({model}) " if model else ""
    write_down(
        db,
        place["review"],
        f"{who}finished a check for {place['college']}",
        place["person"],
    )
    college_done(db, place["review"], place["college"])
    move_on(db, place["review"])


def check(db, me: str, review_id: str, college: str, **answer):
    at_stage(find(db, review_id, me), "checking")
    save_check(db, my_place(db, review_id, me, college), **answer)


def college_done(db, review_id: str, college: str):
    """Tell the reviewers of a college when they can see each other's work."""
    places = [p for p in places_of(db, review_id) if p["college"] == college]
    if any(is_open(place) for place in places):
        return
    notify(
        db,
        [p["person"] for p in places if p["person"] and p["done_at"]],
        f"All checks for {college} are in. You can read them now.",
        link(review_id),
    )


def move_on(db, review_id: str):
    review, places = row(db, review_id), places_of(db, review_id)
    if review["stage"] != "checking" or any(is_open(p) for p in places):
        return
    update(db, review_id, stage="president")
    notify(
        db,
        [review["president"]],
        f"All checks are in. Sum them up: {review['title']}",
        link(review_id),
    )


def decline(db, me: str, review_id: str, college: str):
    review = at_stage(find(db, review_id, me), "checking")
    place = my_place(db, review_id, me, college)
    free_place(db, review, place)


def free_place(db, review, place):
    write_down(
        db,
        review["id"],
        f"gave back a place in {place['college']}",
        place["person"],
    )
    db.execute(
        "UPDATE college_places SET person = NULL WHERE id = ?", (place["id"],)
    )
    notify(
        db,
        [review["owner"]],
        f"{place['college']} needs another reviewer: {review['title']}",
        link(review["id"]),
    )


def give_place(db, me: str, review_id: str, place_id: int, person: str):
    """Fill an empty place, or replace someone who didn't answer."""
    review = owned(db, review_id, me, "checking")
    places = places_of(db, review_id)
    place = next((p for p in places if p["id"] == place_id), None)
    if not place or not is_open(place):
        raise Problem(409, "That place isn't open.")
    can_check(db, review, person)
    db.execute(
        "UPDATE college_places SET person = ? WHERE id = ?", (person, place_id)
    )
    write_down(db, review_id, f"gave away a place in {place['college']}", me)
    invite(db, review, place["college"], person)


def go_on(db, me: str, review_id: str):
    """Don't wait for the missing checks. Everyone can see they're missing."""
    owned(db, review_id, me, "checking")
    places = places_of(db, review_id)
    if not any(place["done_at"] for place in places):
        raise Problem(409, "At least one person has to check it first.")
    waiting = [place for place in places if is_open(place)]
    for place in waiting:
        db.execute(
            "UPDATE college_places SET skipped = 1 WHERE id = ?",
            (place["id"],),
        )
    write_down(
        db, review_id, f"went on without {len(waiting)} missing checks", me
    )
    for college in {place["college"] for place in waiting}:
        college_done(db, review_id, college)
    move_on(db, review_id)


# --- president and clerk ---------------------------------------------------
def set_president(db, me: str, review_id: str, person: str):
    review = owned(db, review_id, me, "checking", "president")
    if people.get(db, person)["owner"] is None:
        raise Problem(404, "That person left the network.")
    if any(p["person"] == person for p in places_of(db, review_id)):
        raise Problem(400, "A reviewer can't be the president too.")
    update(db, review_id, president=person)
    write_down(db, review_id, "chose another president", me)
    notify(
        db,
        [person],
        f"You're the president of a review: {review['title']}",
        link(review_id),
    )


def sum_up(db, me: str, review_id: str, agree: str, disagree: str):
    review = at_stage(find(db, review_id, me), "president")
    if review["president"] != me:
        raise Problem(403, "Only the president can sum it up.")
    write_down(db, review_id, "summed up the checks", me)
    update(db, review_id, agree=agree, disagree=disagree)
    clerk(db, review_id)


def objections_of(db, review_id: str) -> list:
    return [p for p in places_of(db, review_id) if p["objection"]]


def cut(text: str, most: int = 1500) -> str:
    # small models forget the start when a text gets too long
    return text if len(text) <= most else text[:most] + " (cut off here)"


def clerk(db, review_id: str):
    """One text for all seven judges. Asch does this, not a person."""
    review = row(db, review_id)
    lines = ["THE WORK", review["body"]]
    places, parts = places_of(db, review_id), parts_of(db, review_id)
    for college in json.loads(review["colleges"]):
        mine = [p for p in places if p["college"] == college]
        done = [p for p in mine if p["done_at"]]
        lines.append(f"\n{college}: {len(done)} of {PLACES} checks")
        lines += [
            f"{part['agent']} wrote: {cut(part['text'])}"
            for part in parts
            if part["college"] == college
        ]
        for number, place in enumerate(done, 1):
            who = "AI reviewer" if place["model"] else "Reviewer"
            lines.append(
                f"{who} {number}, does it hold up: {place['holds_up']}. "
                + place["text"]
            )
            if place["objection"]:
                lines.append(f"OBJECTION: {place['objection']}")
    lines += [
        "\nTHE PRESIDENT",
        f"They agree: {review['agree']}",
        f"They disagree: {review['disagree']}",
    ]
    packet = "\n".join(lines)
    fingerprint = hashlib.sha256(packet.encode()).hexdigest()
    update(
        db,
        review_id,
        packet=packet,
        fingerprint=fingerprint,
        stage="judges",
    )
    write_down(
        db,
        review_id,
        f"The clerk made one version for all judges ({fingerprint[:12]})",
    )


# --- the end ---------------------------------------------------------------
def involved(db, review) -> set:
    return {
        review["president"],
        *(p["person"] for p in places_of(db, review["id"]) if p["person"]),
    } - {review["owner"]}


def decide(db, me: str, review_id: str, decision: str, reason: str):
    review = owned(db, review_id, me, "decision")
    end(db, review, decision, reason)


def stop(db, me: str, review_id: str, reason: str):
    review = owned(db, review_id, me)
    if review["stage"] in ENDED:
        raise Problem(409, "This review is already over.")
    end(db, review, "stopped", reason)


def end(db, review, stage: str, reason: str):
    update(db, review["id"], stage=stage, reason=reason)
    words = {
        "accepted": "accepted the work",
        "changes": "asked for changes",
        "rejected": "rejected the work",
        "stopped": "stopped the review",
    }[stage]
    write_down(db, review["id"], words, review["owner"])
    notify(
        db,
        involved(db, review),
        f"The owner {words}: {review['title']}",
        link(review["id"]),
    )


def leave(db, me: str):
    """Someone leaves the network. What they finished stays."""
    for review in db.execute(
        "SELECT * FROM college_reviews WHERE owner = ?", (me,)
    ).fetchall():
        if review["stage"] not in ENDED:
            end(db, review, "stopped", "The owner left the network.")
    for place in db.execute(
        "SELECT * FROM college_places WHERE person = ?", (me,)
    ).fetchall():
        review = row(db, place["review"])
        if is_open(place) and review["stage"] not in ENDED:
            free_place(db, review, place)
    for review in db.execute(
        "SELECT * FROM college_reviews WHERE president = ?", (me,)
    ).fetchall():
        if review["stage"] in ("checking", "president"):
            update(db, review["id"], president=review["owner"])
            notify(
                db,
                [review["owner"]],
                f"The president left, so it's you now: {review['title']}",
                link(review["id"]),
            )


# --- what you see ----------------------------------------------------------
def todo(review, places, me: str, running: bool) -> list:
    """Your own next steps. The page only shows buttons for these."""
    stage, owner = review["stage"], review["owner"] == me
    steps = []
    if stage == "checking":
        steps += [
            {"step": "check", "college": p["college"]}
            for p in places
            if p["person"] == me and is_open(p)
        ]
        if owner and any(is_empty(p) for p in places):
            steps.append({"step": "people"})
    if stage == "president" and review["president"] == me:
        steps.append({"step": "president"})
    if stage == "judges" and owner and not running:
        steps.append({"step": "judges"})
    if stage == "decision" and owner:
        steps.append({"step": "decide"})
    return steps


def waiting_for(db, review, places) -> list:
    """The people who have to do something now."""
    stage = review["stage"]
    if stage == "checking":
        who = {p["person"] for p in places if is_open(p) and p["person"]}
        if any(is_empty(p) for p in places):
            who.add(review["owner"])
    elif stage == "president":
        who = {review["president"]}
    elif stage == "decision":
        who = {review["owner"]}
    else:
        who = set()
    cards = [people.card_of(db, person) for person in who]
    return sorted(cards, key=lambda card: card["name"].casefold())


def short(db, review, me: str, running: bool) -> dict:
    places = places_of(db, review["id"])
    return {
        "id": review["id"],
        "title": review["title"],
        "question": review["question"],
        "stage": review["stage"],
        "at": review["at"],
        "owner": people.card_of(db, review["owner"]),
        "colleges": json.loads(review["colleges"]),
        "checks": sum(1 for p in places if p["done_at"]),
        "places": sum(1 for p in places if not p["skipped"]),
        "todo": todo(review, places, me, running),
        "waiting_for": waiting_for(db, review, places),
        "running": running,
    }


def listing(db, me: str, is_running) -> list:
    rows = db.execute(
        "SELECT * FROM college_reviews WHERE owner = ? OR president = ? OR "
        "id IN (SELECT review FROM college_places WHERE person = ?) "
        "ORDER BY at DESC LIMIT 200",
        (me, me, me),
    ).fetchall()
    return [short(db, review, me, is_running(review["id"])) for review in rows]


def show_place(db, place, me: str, is_done: bool) -> dict:
    """Others' answers stay hidden until the whole college is done."""
    shown = {
        "id": place["id"],
        "person": place["person"] and people.card_of(db, place["person"]),
        "model": place["model"],
        "note": PASSED.get(place["model"], ""),
        "me": place["person"] == me,
        "done": bool(place["done_at"]),
        "skipped": bool(place["skipped"]),
    }
    if place["done_at"] and (is_done or shown["me"]):
        shown.update(
            holds_up=place["holds_up"],
            text=place["text"],
            objection=place["objection"],
        )
    return shown


def show_objection(db, place) -> dict:
    return {
        "id": place["id"],
        "college": place["college"],
        "person": place["person"] and people.card_of(db, place["person"]),
        "model": place["model"],
        "text": place["objection"],
        "answers": [
            {**dict(answer), "holds": bool(answer["holds"])}
            for answer in db.execute(
                "SELECT judge, holds, text, model FROM college_answers "
                "WHERE place = ? ORDER BY at",
                (place["id"],),
            )
        ],
    }


def detail(db, me: str, review_id: str, running: bool) -> dict:
    review = find(db, review_id, me)
    places = places_of(db, review_id)
    parts = parts_of(db, review_id)
    colleges, chosen = [], json.loads(review["colleges"])
    for name in chosen:
        mine = [p for p in places if p["college"] == name]
        is_done = not any(is_open(p) for p in mine)
        colleges.append(
            {
                "name": name,
                "done": is_done,
                "places": [show_place(db, p, me, is_done) for p in mine],
                "parts": [dict(p) for p in parts if p["college"] == name],
            }
        )
    rows = log_rows(db, review_id)
    checking = review["stage"] == "checking"
    open_colleges = {c["name"] for c in colleges if not c["done"]}
    return {
        **short(db, review, me, running),
        "body": review["body"],
        "record": review["record"],
        "mine": review["owner"] == me,
        "president": people.card_of(db, review["president"]),
        "colleges": colleges,
        "other_parts": [dict(p) for p in parts if p["college"] not in chosen],
        "can_go_on": checking
        and review["owner"] == me
        and any(p["done_at"] for p in places),
        "agree": review["agree"],
        "disagree": review["disagree"],
        "objections": [
            show_objection(db, place)
            for place in objections_of(db, review_id)
            if place["college"] not in open_colleges
        ],
        "votes": [
            dict(vote)
            for vote in db.execute(
                "SELECT judge, verdict, score, reasoning, model FROM "
                "college_votes WHERE review = ? ORDER BY at",
                (review_id,),
            )
        ],
        "judges_error": review["judges_error"],
        "fingerprint": review["fingerprint"],
        "reason": review["reason"],
        "log": [
            {
                "text": line["text"],
                "at": line["at"],
                "person": line["person"]
                and people.card_of(db, line["person"]),
            }
            for line in rows
        ],
        "intact": is_intact(rows),
    }
