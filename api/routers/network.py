"""The Asch Network: people, rooms and research records."""

from contextlib import contextmanager
from typing import Annotated, List, Literal, Optional

from fastapi import APIRouter, Depends
from pydantic import AfterValidator, BaseModel, Field, StringConstraints

from api.dependencies import get_current_user
from api.routers.conversations import owner_id
from network import judges, people, records, rooms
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
