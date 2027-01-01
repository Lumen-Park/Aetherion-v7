"""The Asch Network: people, rooms and research records."""

from contextlib import contextmanager
from typing import Annotated, List, Literal, Optional

from fastapi import APIRouter, Depends
from pydantic import AfterValidator, BaseModel, Field, StringConstraints

from api.dependencies import get_current_user
from api.routers.conversations import owner_id
from core import judge_models
from network import (
    chat_work,
    college_judges,
    colleges,
    judges,
    people,
    records,
    rooms,
)
from network.store import Problem, connect

router = APIRouter(prefix="/network")


def text(most: int, least: int = 1):
    return Annotated[
        str,
        StringConstraints(
            strip_whitespace=True, min_length=least, max_length=most
        ),
    ]


def web_link(value: str) -> str:
    # anything else, like javascript:, would run when someone clicks it
    if value and not value.startswith(("https://", "http://")):
        raise ValueError("A link starts with https://")
    return value


Link = Annotated[text(500, 0), AfterValidator(web_link)]
Short = text(120, 0)
Id = text(64)


class Profile(BaseModel):
    name: text(120)
    position: Short = ""
    institution: Short = ""
    department: Short = ""
    country: Short = ""
    bio: text(1500, 0) = ""
    link: Link = ""
    fields: List[text(60)] = Field(default=[], max_length=12)
    hidden: List[Literal[people.HIDEABLE]] = []
    follows: List[text(60)] = Field(default=[], max_length=30)
    listed: bool = True


class NewRoom(BaseModel):
    kind: Literal[tuple(rooms.SIZES)]
    title: text(160)
    question: text(2000, 0) = ""
    field: text(60)
    invite: List[Id] = Field(default=[], max_length=49)


class Answer(BaseModel):
    text: text(8000)
    sure: int = Field(ge=0, le=100)


class Change(BaseModel):
    text: text(8000)
    reason: text(2000)


class Words(BaseModel):
    text: text(8000)


class Reason(BaseModel):
    reason: text(4000, 10)


class Person(BaseModel):
    person: Id


class Work(BaseModel):
    body: text(60000)
    evidence: text(8000, 0) = ""


class NewRecord(Work):
    room: Optional[Id] = None
    authors: List[Id] = Field(default=[], max_length=49)
    kind: Literal[records.KINDS]
    title: text(240)
    question: text(2000)
    field: text(60)
    licence: Literal[records.LICENCES]


class Revision(Work):
    note: text(1000)


class Outcome(BaseModel):
    outcome: Literal["upheld", "answered"]


class Review(BaseModel):
    text: text(12000, 40)


class Attempt(BaseModel):
    same: bool
    link: Annotated[text(500, 8), AfterValidator(web_link)]
    text: text(8000)


class WorkSource(BaseModel):
    """A document from a chat, one of your records, or neither."""

    chat: Optional[Id] = None
    document: Optional[Id] = None
    record: Optional[Id] = None


class Topic(WorkSource):
    text: text(70000)


class College(BaseModel):
    name: Literal[tuple(colleges.COLLEGES)]
    people: List[Id] = Field(default=[], max_length=colleges.PLACES)


class NewCollegeReview(WorkSource):
    title: text(240)
    question: text(4000)
    body: text(60000)
    colleges: List[College] = Field(
        min_length=1, max_length=len(colleges.COLLEGES)
    )
    president: Optional[Id] = None


class Check(BaseModel):
    college: Literal[tuple(colleges.COLLEGES)]
    holds_up: Literal["yes", "changes", "no"]
    text: text(8000, 10)
    objection: text(4000, 0) = ""


class CollegeName(BaseModel):
    college: Literal[tuple(colleges.COLLEGES)]


class Summary(BaseModel):
    agree: text(8000)
    disagree: text(8000)


class Decision(BaseModel):
    decision: Literal[colleges.DECISIONS]
    reason: text(4000, 3)


class Why(BaseModel):
    reason: text(4000, 3)


User = Annotated[dict, Depends(get_current_user)]


@contextmanager
def member(user: dict):
    """The database and your profile."""
    with connect() as db:
        me = people.find(db, owner_id(user))
        if not me:
            raise Problem(403, "Make your profile first.")
        yield db, me


# --- you -------------------------------------------------------------------
@router.get("/me")
def me(user: User):
    with connect() as db:
        person = people.find(db, owner_id(user))
        unread = people.unread(db, person["id"]) if person else 0
    return {
        "person": person and people.mine(person),
        "unread": unread,
        # with login off everyone is the same person
        "alone": bool(user.get("auth_disabled")),
        "kinds": records.KINDS,
        "licences": records.LICENCES,
    }


@router.put("/me")
def save_me(user: User, body: Profile):
    with connect() as db:
        person = people.save(db, owner_id(user), body.model_dump())
        return people.mine(person)


@router.delete("/me", status_code=204)
def leave_network(user: User):
    with member(user) as (db, me):
        colleges.leave(db, me["id"])
        people.leave(db, me["id"])


@router.get("/me/export")
def export(user: User):
    with member(user) as (db, me):
        return people.export(db, me)


@router.get("/notices")
def notices(user: User):
    with member(user) as (db, me):
        return {"notices": people.notices(db, me["id"])}


@router.post("/notices/read", status_code=204)
def read_notices(user: User):
    with member(user) as (db, me):
        db.execute("UPDATE notices SET read = 1 WHERE person = ?", (me["id"],))


@router.get("/feed")
def feed(user: User, following: bool = False):
    with member(user) as (db, me):
        return {"events": records.feed(db, me, following)}


# --- people ----------------------------------------------------------------
@router.get("/people")
def directory(user: User, search: str = ""):
    with member(user) as (db, me):
        return {"people": people.directory(db, me["id"], search[:200])}


@router.get("/people/{person_id}")
def profile(user: User, person_id: str):
    with member(user) as (db, me):
        return {
            **people.profile(db, person_id, me["id"]),
            "records": records.of_person(db, person_id),
        }


@router.put("/people/{person_id}/follow", status_code=204)
def follow(user: User, person_id: str):
    with member(user) as (db, me):
        people.follow(db, me, person_id, True)


@router.delete("/people/{person_id}/follow", status_code=204)
def unfollow(user: User, person_id: str):
    with member(user) as (db, me):
        people.follow(db, me, person_id, False)


# --- rooms -----------------------------------------------------------------
@router.get("/rooms")
def list_rooms(user: User):
    with member(user) as (db, me):
        return rooms.listing(db, me["id"])


@router.post("/rooms", status_code=201)
def open_room(user: User, body: NewRoom):
    with member(user) as (db, me):
        return rooms.create(db, me, **body.model_dump())


@router.get("/rooms/{room_id}")
def room(user: User, room_id: str):
    with member(user) as (db, me):
        result = rooms.detail(db, me["id"], room_id)
        if result["open"]:
            result["records"] = records.of_room(db, room_id)
        return result


@router.post("/rooms/{room_id}/join", status_code=204)
def join_room(user: User, room_id: str):
    with member(user) as (db, me):
        rooms.join(db, me["id"], room_id)


@router.post("/rooms/{room_id}/leave", status_code=204)
def leave_room(user: User, room_id: str):
    with member(user) as (db, me):
        rooms.leave(db, me["id"], room_id)


@router.post("/rooms/{room_id}/invite", status_code=204)
def invite(user: User, room_id: str, body: Person):
    with member(user) as (db, me):
        rooms.add(db, me, room_id, body.person)


@router.post("/rooms/{room_id}/read", status_code=204)
def read_first(user: User, room_id: str):
    with member(user) as (db, me):
        rooms.read_first(db, me["id"], room_id)


@router.post("/rooms/{room_id}/answer", status_code=204)
def answer(user: User, room_id: str, body: Answer):
    with member(user) as (db, me):
        rooms.answer(db, me, room_id, body.text, body.sure)


@router.post("/rooms/{room_id}/change", status_code=204)
def change_answer(user: User, room_id: str, body: Change):
    with member(user) as (db, me):
        rooms.change(db, me, room_id, body.text, body.reason)


@router.post("/rooms/{room_id}/messages", status_code=204)
def say(user: User, room_id: str, body: Words):
    with member(user) as (db, me):
        rooms.say(db, me, room_id, body.text)


@router.post("/rooms/{room_id}/messages/{message}/hide", status_code=204)
def hide(user: User, room_id: str, message: int, body: Reason):
    with member(user) as (db, me):
        rooms.hide(db, me["id"], room_id, message, body.reason)


# --- research records ------------------------------------------------------
@router.get("/records")
def my_records(user: User):
    with member(user) as (db, me):
        return records.mine(db, me["id"])


@router.post("/records", status_code=201)
def new_record(user: User, body: NewRecord):
    with member(user) as (db, me):
        work = body.model_dump()
        record_id = records.create(
            db, me["id"], work.pop("room"), work.pop("authors"), work
        )
        return {"id": record_id}


@router.get("/records/{record_id}")
def record(user: User, record_id: str):
    with member(user) as (db, me):
        return {
            **records.detail(db, me["id"], record_id),
            "judges_reading": judges.is_running(record_id),
        }


@router.post("/records/{record_id}/revisions", status_code=204)
def revise(user: User, record_id: str, body: Revision):
    with member(user) as (db, me):
        records.revise(db, me["id"], record_id, **body.model_dump())


@router.post("/records/{record_id}/agree", status_code=204)
def agree(user: User, record_id: str):
    with member(user) as (db, me):
        records.agree(db, me["id"], record_id)


@router.delete("/records/{record_id}/author", status_code=204)
def remove_my_name(user: User, record_id: str):
    with member(user) as (db, me):
        records.remove_my_name(db, me["id"], record_id)


@router.post("/records/{record_id}/withdraw", status_code=204)
def withdraw(user: User, record_id: str, body: Reason):
    with member(user) as (db, me):
        records.withdraw(db, me["id"], record_id, body.reason)


@router.post("/records/{record_id}/judges", status_code=202)
def ask_judges(user: User, record_id: str):
    with member(user) as (_, me):
        pass
    judges.ask(me["id"], record_id)
    return {"judges_reading": True}


@router.post("/records/{record_id}/objections", status_code=204)
def object_to(user: User, record_id: str, body: Reason):
    with member(user) as (db, me):
        records.object_to(db, me["id"], record_id, body.reason)


@router.post("/objections/{objection_id}/replies", status_code=204)
def reply(user: User, objection_id: int, body: Words):
    with member(user) as (db, me):
        records.reply(db, me["id"], objection_id, body.text)


@router.post("/objections/{objection_id}/close", status_code=204)
def close(user: User, objection_id: int, body: Outcome):
    with member(user) as (db, me):
        records.close(db, me["id"], objection_id, body.outcome)


@router.post("/records/{record_id}/reviews", status_code=204)
def review(user: User, record_id: str, body: Review):
    with member(user) as (db, me):
        records.review(db, me["id"], record_id, body.text)


@router.put("/reviews/{review_id}/useful", status_code=204)
def useful(user: User, review_id: int):
    with member(user) as (db, me):
        records.mark_useful(db, me["id"], review_id)


@router.post("/records/{record_id}/attempts", status_code=204)
def attempt(user: User, record_id: str, body: Attempt):
    with member(user) as (db, me):
        records.attempt(
            db, me["id"], record_id, body.same, body.link, body.text
        )


@router.put("/records/{record_id}/saved", status_code=204)
def save_record(user: User, record_id: str):
    with member(user) as (db, me):
        records.keep(db, me["id"], record_id, True)


@router.delete("/records/{record_id}/saved", status_code=204)
def unsave_record(user: User, record_id: str):
    with member(user) as (db, me):
        records.keep(db, me["id"], record_id, False)


# --- college reviews -------------------------------------------------------
def work_from(db, user: dict, me, source: WorkSource) -> dict:
    """The text comes from the server, so a part can't be made up."""
    if source.chat and source.document:
        return chat_work.document(owner_id(user), source.chat, source.document)
    if source.record:
        record = records.written_by(db, source.record, me["id"])
        work = db.execute(
            "SELECT body, evidence FROM revisions WHERE record = ? "
            "ORDER BY number DESC LIMIT 1",
            (record["id"],),
        ).fetchone()
        evidence = work["evidence"]
        return {
            "title": record["title"],
            "question": record["question"],
            "body": work["body"]
            + (f"\n\nEvidence:\n{evidence}" if evidence else ""),
            "record": record["id"],
        }
    return {}


@router.get("/colleges")
def college_reviews(user: User):
    with member(user) as (db, me):
        return {
            "reviews": colleges.listing(
                db, me["id"], college_judges.is_running
            )
        }


@router.get("/colleges/options")
def college_options(user: User):
    """What you can send in."""
    with member(user) as (db, me):
        return {
            "colleges": colleges.COLLEGES,
            "documents": chat_work.documents(owner_id(user)),
            "records": [
                dict(row)
                for row in db.execute(
                    "SELECT id, title FROM records WHERE withdrawn_at IS NULL "
                    "AND id IN (SELECT record FROM authors WHERE person = ?) "
                    "ORDER BY at DESC",
                    (me["id"],),
                )
            ],
        }


@router.post("/colleges/work")
def load_work(user: User, body: WorkSource):
    with member(user) as (db, me):
        work = work_from(db, user, me, body)
        if not work:
            raise Problem(400, "Pick a document or a record.")
        return work


@router.post("/colleges/fit")
def fitting_colleges(user: User, body: Topic):
    """The colleges that fit, and people who know those fields."""
    with member(user) as (db, me):
        work = work_from(db, user, me, body)
        without = {me["id"]}
        if work.get("record"):
            without |= records.author_ids(db, work["record"])
        fit = colleges.suggest(body.text, work.get("parts", []))
        # the fitting ones choose first, each person is only used once
        order = dict.fromkeys(fit + colleges.COLLEGES)
        return {
            "colleges": fit,
            "people": colleges.suggest_people(db, order, without),
        }


@router.post("/colleges", status_code=201)
def start_college_review(user: User, body: NewCollegeReview):
    with member(user) as (db, me):
        source = work_from(db, user, me, body)
        work = {
            "title": body.title,
            "question": body.question,
            "body": body.body,
            "record": source.get("record"),
            "parts": source.get("parts", []),
        }
        return colleges.create(
            db,
            me,
            work,
            [college.model_dump() for college in body.colleges],
            body.president,
        )


@router.get("/colleges/{review_id}")
def college_review(user: User, review_id: str):
    with member(user) as (db, me):
        review = colleges.detail(
            db, me["id"], review_id, college_judges.is_running(review_id)
        )
    asking = review["mine"] and review["stage"] == "checking"
    model = judge_models.reviewer() if asking else ""
    return {
        **review,
        "ai_reviewer": model,
        "ai_note": judge_models.PASSED.get(model, ""),
    }


@router.post("/colleges/{review_id}/check", status_code=204)
def save_check(user: User, review_id: str, body: Check):
    with member(user) as (db, me):
        colleges.check(db, me["id"], review_id, **body.model_dump())


@router.post("/colleges/{review_id}/decline", status_code=204)
def decline_check(user: User, review_id: str, body: CollegeName):
    with member(user) as (db, me):
        colleges.decline(db, me["id"], review_id, body.college)


@router.put("/colleges/{review_id}/places/{place_id}", status_code=204)
def give_place(user: User, review_id: str, place_id: int, body: Person):
    with member(user) as (db, me):
        colleges.give_place(db, me["id"], review_id, place_id, body.person)


@router.post("/colleges/{review_id}/ai", status_code=202)
def ai_reviewers(user: User, review_id: str):
    with member(user) as (_, me):
        pass
    college_judges.fill_places(me["id"], review_id)


@router.post("/colleges/{review_id}/go-on", status_code=204)
def go_on(user: User, review_id: str):
    with member(user) as (db, me):
        colleges.go_on(db, me["id"], review_id)


@router.put("/colleges/{review_id}/president", status_code=204)
def choose_president(user: User, review_id: str, body: Person):
    with member(user) as (db, me):
        colleges.set_president(db, me["id"], review_id, body.person)


@router.post("/colleges/{review_id}/summary", status_code=204)
def sum_up(user: User, review_id: str, body: Summary):
    with member(user) as (db, me):
        colleges.sum_up(db, me["id"], review_id, **body.model_dump())
    try:
        college_judges.start_judges(review_id)
    except Problem as problem:  # the summary is saved, the judges come later
        with connect() as db:
            colleges.update(db, review_id, judges_error=str(problem))


@router.post("/colleges/{review_id}/judges", status_code=202)
def ask_college_judges(user: User, review_id: str):
    with member(user) as (_, me):
        pass
    college_judges.ask_judges(me["id"], review_id)


@router.post("/colleges/{review_id}/decide", status_code=204)
def decide(user: User, review_id: str, body: Decision):
    with member(user) as (db, me):
        colleges.decide(db, me["id"], review_id, **body.model_dump())


@router.post("/colleges/{review_id}/stop", status_code=204)
def stop_college_review(user: User, review_id: str, body: Why):
    with member(user) as (db, me):
        colleges.stop(db, me["id"], review_id, body.reason)
