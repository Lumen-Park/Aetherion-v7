"""Blind checks: groups test a claim without seeing each other's answers first."""

import json
from typing import Annotated, List, Literal

from fastapi import APIRouter, Depends, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from api.dependencies import get_current_user, require_role
from api.routers.phone import phone
from network import blind, blind_store
from network.blind import Hash, Key, words
from network.store import Problem

router = APIRouter(prefix="/blind")

User = Annotated[dict, Depends(get_current_user)]
Member = Annotated[dict, Depends(require_role("operator"))]
Admin = Annotated[dict, Depends(require_role("admin"))]


class Name(BaseModel):
    name: words(80, 1)


class Card(BaseModel):
    card: words(4000, 20)


class NewClaim(BaseModel):
    title: words(200, 1)
    claim: words(2000, 1)
    method: words(8000, 1)
    groups: List[Key] = Field(min_length=1, max_length=blind.MOST_GROUPS - 1)


class Share(BaseModel):
    other: Key
    what: Literal[tuple(blind.SHARED)]
    note: words(1000, 1)


async def read_json(request: Request):
    """Strangers can send this too, so stop before it's too big."""
    data = b""
    async for part in request.stream():
        data += part
        if len(data) > blind_store.MOST_BYTES:
            raise Problem(413, "That's too big.")
    try:
        return json.loads(data)
    except (ValueError, RecursionError):
        raise Problem(422, "That file isn't readable.") from None


Json = Annotated[object, Depends(read_json)]


@router.get("")
def overview(user: User):
    return {
        "us": blind_store.about_us(phone(user)["address"]),
        "groups": blind_store.groups(),
        "checks": blind_store.checks(),
        "can": {
            "answer": user["role"] in ("operator", "admin"),
            "manage": user["role"] == "admin",
        },
    }


@router.put("/name", status_code=204)
def rename(body: Name, user: Admin):
    blind_store.rename(body.name)


@router.post("/groups")
def add_group(body: Card, user: Admin):
    return blind_store.add_group(body.card)


@router.delete("/groups/{key}", status_code=204)
def remove_group(key: str, user: Admin):
    blind_store.remove_group(key)


@router.post("/claims", status_code=201)
def new_claim(body: NewClaim, user: Member):
    found = blind_store.new_claim(
        body.title, body.claim, body.method, body.groups
    )
    return {"id": found}


@router.get("/claims/{claim}")
def one(claim: Hash, user: User):
    return blind_store.one(claim)


@router.post("/claims/{claim}/lock", status_code=204)
def lock(claim: Hash, body: blind.Answer, user: Member):
    blind_store.lock(claim, body.model_dump())


@router.post("/claims/{claim}/close", status_code=204)
def close(claim: Hash, user: Member):
    blind_store.close(claim)


@router.post("/claims/{claim}/share", status_code=204)
def share(claim: Hash, body: Share, user: Member):
    blind_store.share(claim, body.other, body.what, body.note)


@router.get("/claims/{claim}/file")
def proof(claim: Hash, user: User):
    return JSONResponse(
        blind_store.proof(claim),
        headers={
            "Content-Disposition": 'attachment; filename="blind-check.json"'
        },
    )


@router.post("/file")
def take_file(body: Json, user: Member):
    return blind_store.take_file(body)


@router.post("/exchange")
def exchange(user: Member):
    """Ask every group with an address. One that's offline is no problem."""
    found = {"new": 0, "problems": []}
    for group in blind_store.groups():
        if group["address"]:
            try:
                found["new"] += blind_store.exchange(group["key"])
            except Problem as problem:
                found["problems"].append(str(problem))
    return found


# no login here: the letter is signed by a group we know
@router.post("/sync")
def sync(body: Json):
    if not isinstance(body, dict):
        raise Problem(422, "That isn't a letter from Asch.")
    return blind_store.answer_letter(body)
