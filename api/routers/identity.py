"""Sign in with a key that stays on your device. See core/identity.py."""

import os
from typing import Annotated, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, StringConstraints

from api.dependencies import get_current_user, require_role
from core import identity
from core.auth import AuthManager
from utils.tamper_log import TamperProofLogger

router = APIRouter(prefix="/identity")

Key = Annotated[str, StringConstraints(min_length=43, max_length=43)]
Signature = Annotated[str, StringConstraints(min_length=86, max_length=86)]
Question = Annotated[str, StringConstraints(max_length=200)]
Code = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=8, max_length=64)
]
Name = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)
]
Role = Literal[identity.ROLES]


class Signed(BaseModel):
    question: Question = ""
    signature: str = ""


class Login(BaseModel):
    key: Key
    question: Question
    signature: Signature


class Join(Login):
    code: Code
    device: Name
    name: str = ""
    recovery: str = ""


class FirstDevice(Login):
    device: Name
    name: Name
    recovery: Key


class Recover(Login):
    recovery: Key
    proof: Signature
    device: Name


class Invite(Signed):
    role: Role = "viewer"


class NewRecovery(Signed):
    key: Key


class Change(BaseModel):
    role: Optional[Role] = None
    blocked: Optional[bool] = None


class Nonce(BaseModel):
    nonce: Key


class OneCode(BaseModel):
    code: Code


def accounts() -> identity.Identity:
    auth = AuthManager()
    if not auth.auth_enabled:
        raise identity.Refused(
            "Login is off on this server. Turn it on with: "
            "python run.py --login",
            409,
        )
    return identity.Identity(auth.jwt_secret)


def note(event: str, by: str, **about) -> None:
    """In the same log as your decisions: who let whom in."""
    TamperProofLogger(
        os.getenv("ASCH_AUDIT_LOG_PATH", "./audit/audit.log")
    ).write(event, {"by": by, **about})


def token_for(person: dict) -> dict:
    return {
        "access_token": AuthManager.generate_jwt(
            person["sub"],
            person["role"],
            AuthManager().jwt_secret,
            device=person["device"],
        ),
        "role": person["role"],
        "name": person["name"],
    }


Accounts = Annotated[identity.Identity, Depends(accounts)]
User = Annotated[dict, Depends(get_current_user)]
Admin = Annotated[dict, Depends(require_role("admin"))]


# --- without a login --------------------------------------------------------
@router.post("/hello")
def hello(body: Nonce, ids: Accounts):
    return {"server": ids.server, "signature": ids.prove(body.nonce)}


@router.post("/question")
def question(ids: Accounts):
    return {"question": ids.ask(), "server": ids.server}


@router.post("/login")
def login(body: Login, ids: Accounts):
    return token_for(ids.sign_in(body.key, body.question, body.signature))


@router.post("/code")
def look_at_code(body: OneCode, ids: Accounts):
    return ids.look_at_code(body.code)


@router.post("/join")
def join(body: Join, ids: Accounts):
    person = ids.join(
        body.code,
        body.key,
        body.question,
        body.signature,
        body.device,
        body.name.strip()[:80],
        body.recovery,
    )
    note("device_added", person["sub"], key=body.key, how="code")
    return token_for(person)


@router.post("/recover")
def recover(body: Recover, ids: Accounts):
    person = ids.recover(
        body.recovery,
        body.key,
        body.question,
        body.signature,
        body.proof,
        body.device,
    )
    note("device_added", person["sub"], key=body.key, how="recovery code")
    return token_for(person)


# --- your account -----------------------------------------------------------
@router.get("/me")
def me(user: User, ids: Accounts):
    return {
        "person": identity.account(user["sub"]),
        "device": user.get("device"),
        "role": user["role"],
    }


@router.post("/devices")
def first_device(body: FirstDevice, user: User, ids: Accounts):
    if user.get("device"):
        raise HTTPException(
            409, "This device has a key. Use a code to add another one."
        )
    person = ids.first_device(
        user,
        body.key,
        body.question,
        body.signature,
        body.device,
        body.name,
        body.recovery,
    )
    note("device_added", person["sub"], key=body.key, how="access key")
    return {**token_for(person), "new": person["new"]}


@router.delete("/devices/{key}", status_code=204)
def remove_device(key: Key, user: User, ids: Accounts):
    ids.remove_device(user, key)
    note("device_removed", user["sub"], key=key)


@router.post("/pair")
def pair(body: Signed, user: User, ids: Accounts):
    return {
        "code": ids.pairing_code(user, body.question, body.signature),
        "minutes": identity.PAIR_SECONDS // 60,
    }


@router.put("/recovery", status_code=204)
def new_recovery(body: NewRecovery, user: User, ids: Accounts):
    ids.new_recovery(user, body.key, body.question, body.signature)
    note("recovery_code_changed", user["sub"])


# --- people, for admins -----------------------------------------------------
@router.get("/people")
def people(user: Admin, ids: Accounts):
    return {"people": identity.everyone()}


@router.post("/invites")
def invite(body: Invite, user: Admin, ids: Accounts):
    code = ids.invite(user, body.role, body.question, body.signature)
    note("invited", user["sub"], role=body.role)
    return {"code": code, "days": identity.INVITE_SECONDS // 86400}


@router.patch("/people/{person}", status_code=204)
def change_person(person: str, body: Change, user: Admin, ids: Accounts):
    ids.change_person(user, person, body.role, body.blocked)
    note(
        "person_changed",
        user["sub"],
        person=person,
        **body.model_dump(exclude_none=True),
    )
