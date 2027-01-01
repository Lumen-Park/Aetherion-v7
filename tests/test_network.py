"""People, rooms, records, and who may see what."""

import json

import pytest
from fastapi.testclient import TestClient

from api.main import app
from core.auth import AuthManager
from core.protocol import LLMWrapper
from network import judges

SECRET = "s" * 40


@pytest.fixture(autouse=True)
def server(monkeypatch, tmp_path):
    monkeypatch.setenv("ASCH_NETWORK_DB", str(tmp_path / "network.sqlite3"))
    monkeypatch.setenv("ASCH_REQUIRE_AUTH", "true")
    monkeypatch.setenv("ASCH_JWT_SECRET", SECRET)


class Person:
    def __init__(self, name, **profile):
        token = AuthManager.generate_jwt(name.lower(), "viewer", SECRET)
        self.http = TestClient(
            app, headers={"Authorization": f"Bearer {token}"}
        )
        self.name = name
        body = {"name": name, "fields": ["physics"], **profile}
        self.id = self.do("put", "/me", 200, **body)["id"]

    def do(self, method, url, status=204, **body):
        extra = {"json": body} if body else {}
        reply = getattr(self.http, method)(f"/api/network{url}", **extra)
        assert reply.status_code == status, reply.text
        return reply.json() if reply.content else None

    def get(self, url, status=200):
        return self.do("get", url, status)

    def room(self, kind="group", invite=(), question="Is it flat?"):
        return self.do(
            "post",
            "/rooms",
            201,
            kind=kind,
            title="Shapes",
            question=question,
            field="physics",
            invite=[p.id for p in invite],
        )["id"]

    def record(self, room=None, authors=(), publish=False):
        record = self.do(
            "post",
            "/records",
            201,
            room=room,
            authors=[a.id for a in authors],
            kind="finding",
            title="It is round",
            question="Is it flat?",
            field="physics",
            licence="CC BY 4.0",
            body="Secret draft: ships go over the horizon.",
        )["id"]
        if publish:
            self.do("post", f"/records/{record}/agree")
        return record


@pytest.fixture
def ana():
    return Person("Ana", country="Brazil", position="Student")


@pytest.fixture
def ben():
    return Person("Ben", country="Germany", hidden=["country"])


@pytest.fixture
def eve():
    return Person("Eve", country="Japan")


REASON = "The ships were too far away to see."


def status(person, record):
    return person.get(f"/records/{record}")["status"]


def test_login_and_profile_come_first():
    assert TestClient(app).get("/api/network/me").status_code == 401
    token = AuthManager.generate_jwt("new", "viewer", SECRET)
    http = TestClient(app, headers={"Authorization": f"Bearer {token}"})
    assert http.get("/api/network/me").json()["person"] is None
    assert http.get("/api/network/rooms").status_code == 403


def test_hidden_fields_cannot_be_seen_or_guessed(ana, ben):
    assert "country" not in ana.get(f"/people/{ben.id}")
    assert ana.get("/people?search=germany")["people"] == []
    found = ana.get("/people?search=brazil student")["people"]
    assert [p["name"] for p in found] == ["Ana"]
    assert ben.get("/me")["person"]["country"] == "Germany"
    # the login name is nobody's business
    assert '"owner"' not in json.dumps(ana.get(f"/people/{ben.id}"))


def test_links_cannot_run_code(ana):
    body = {"name": "Ana", "link": "javascript:alert(1)"}
    ana.do("put", "/me", 422, **body)


def test_nobody_sees_answers_before_giving_one(ana, ben):
    room = ana.room(invite=[ben])
    ben.do("post", f"/rooms/{room}/join")
    ana.do("post", f"/rooms/{room}/answer", text="No, round", sure=90)
    ana.do("post", f"/rooms/{room}/messages", text="horizon!")
    ana.record(room)

    before = ben.get(f"/rooms/{room}")
    assert before["answered"] == [ana.id]
    assert not {"answers", "messages", "records"} & set(before)
    assert "horizon" not in json.dumps(before)
    assert "round" not in json.dumps(ben.get("/notices"))
    ben.do("post", f"/rooms/{room}/messages", 403, text="hi")

    ben.do("post", f"/rooms/{room}/answer", text="Yes, flat", sure=20)
    after = ben.get(f"/rooms/{room}")
    assert [a["text"] for a in after["answers"]] == ["No, round", "Yes, flat"]
    assert all(a["blind"] for a in after["answers"])
    assert after["records"][0]["status"] == "draft"


def test_reading_first_is_remembered(ana, ben):
    room = ana.room("public")
    ana.do("post", f"/rooms/{room}/answer", text="No", sure=90)
    ben.do("post", f"/rooms/{room}/read")
    assert ben.get(f"/rooms/{room}")["answers"][0]["text"] == "No"
    ben.do("post", f"/rooms/{room}/join")
    ben.do("post", f"/rooms/{room}/answer", text="No too", sure=90)
    assert not ben.get(f"/rooms/{room}")["answers"][1]["blind"]


def test_private_rooms_and_drafts_stay_private(ana, ben, eve):
    room = ana.room(invite=[ben])
    ana.do("post", f"/rooms/{room}/answer", text="No", sure=90)
    record = ana.record(room)
    for url in (f"/rooms/{room}", f"/records/{record}"):
        eve.get(url, 404)
    for url in (
        f"/rooms/{room}/join",
        f"/rooms/{room}/read",
        f"/records/{record}/agree",
        f"/records/{record}/judges",
    ):
        eve.do("post", url, 404)
    eve.do("post", f"/records/{record}/objections", 404, reason=REASON)
    eve.do("post", f"/rooms/{room}/invite", 404, person=eve.id)
    eve.do("put", f"/records/{record}/saved", 404)
    assert eve.get("/rooms") == {"mine": [], "public": []}
    assert eve.get("/feed")["events"] == []
    # invited, but not in yet
    ben.get(f"/records/{record}", 404)
    ben.do("post", f"/rooms/{room}/read", 403)
    assert "answers" not in ben.get(f"/rooms/{room}")
    # in, but hasn't answered yet
    ben.do("post", f"/rooms/{room}/join")
    ben.get(f"/records/{record}", 404)


def test_leaving_a_room_closes_it(ana, ben):
    room = ana.room(invite=[ben], question="")
    ben.do("post", f"/rooms/{room}/join")
    record = ana.record(room)
    ben.get(f"/records/{record}")
    ben.do("post", f"/rooms/{room}/leave")
    ben.get(f"/rooms/{room}", 404)
    ben.get(f"/records/{record}", 404)


def test_a_group_fits_five(ana):
    others = [Person(f"P{i}") for i in range(5)]
    room = ana.room(invite=others[:4])
    ana.do("post", f"/rooms/{room}/invite", 409, person=others[4].id)


def test_all_authors_have_to_agree(ana, ben, eve):
    room = ana.room(invite=[ben], question="")
    ana.do("post", "/records", 400, **draft(room, [eve]))
    ben.do("post", f"/rooms/{room}/join")
    record = ana.record(room, [ben])
    ana.do("post", f"/records/{record}/agree")
    eve.get(f"/records/{record}", 404)
    # a new version needs a new yes from everyone
    ana.do(
        "post", f"/records/{record}/revisions", body="New text", note="typo"
    )
    ben.do("post", f"/records/{record}/agree")
    eve.get(f"/records/{record}", 404)
    ana.do("post", f"/records/{record}/agree")
    seen = eve.get(f"/records/{record}")
    assert seen["status"] == "shared"
    # the old draft and the private room aren't shown to outsiders
    assert [r["number"] for r in seen["revisions"]] == [2]
    assert seen["room"] is None


def draft(room, authors):
    return {
        "room": room,
        "authors": [a.id for a in authors],
        "kind": "paper",
        "title": "T",
        "question": "Q",
        "field": "physics",
        "licence": "CC0 1.0",
        "body": "B",
    }


def test_an_objection_cannot_be_closed_by_the_other_side(ana, ben, eve):
    record = ana.record(publish=True)
    ana.do("post", f"/records/{record}/objections", 403, reason=REASON)
    ben.do("post", f"/records/{record}/objections", reason=REASON)
    assert status(eve, record) == "disputed"
    number = eve.get(f"/records/{record}")["objections"][0]["id"]
    close = f"/objections/{number}/close"
    ben.do("post", close, 409, outcome="answered")  # nobody replied yet
    ana.do("post", f"/objections/{number}/replies", text="I used a telescope")
    ana.do("post", close, 403, outcome="answered")
    eve.do("post", close, 403, outcome="answered")
    ben.do("post", close, 403, outcome="upheld")
    ben.do("post", close, outcome="answered")
    assert status(eve, record) == "shared"
    assert len(eve.get(f"/records/{record}")["objections"]) == 1
    for url in (f"/objections/{number}", f"/records/{record}"):
        reply = ana.http.delete(f"/api/network{url}")
        assert reply.status_code in (404, 405)


def test_corrected_after_an_accepted_objection(ana, ben):
    record = ana.record(publish=True)
    ben.do("post", f"/records/{record}/objections", reason=REASON)
    number = ben.get(f"/records/{record}")["objections"][0]["id"]
    ana.do("post", f"/objections/{number}/close", outcome="upheld")
    assert status(ben, record) == "disputed"  # right, but not fixed yet
    ana.do("post", f"/records/{record}/revisions", body="Fixed", note="closer")
    seen = ben.get(f"/records/{record}")
    assert seen["status"] == "corrected"
    assert [r["number"] for r in seen["revisions"]] == [2, 1]
    assert ana.get(f"/people/{ana.id}")["track_record"]["corrected"] == 1
    mine = ana.get(f"/people/{ben.id}")["track_record"]
    assert (mine["objections"], mine["objections_upheld"]) == (1, 1)


def test_reviews_come_from_outside_and_from_two_people(ana, ben, eve):
    room = ana.room(invite=[ben], question="")
    ben.do("post", f"/rooms/{room}/join")
    record = ana.record(room, publish=True)
    words = "I checked every step and the numbers in the second table."
    url = f"/records/{record}/reviews"
    ana.do("post", url, 403, text=words)
    ben.do("post", url, 403, text=words)
    eve.do("post", url, text=words)
    eve.do("post", url, 409, text=words)
    assert status(eve, record) == "shared"
    Person("Zoe").do("post", url, text=words)
    assert status(eve, record) == "reviewed"
    # a new version has to be reviewed again
    ana.do("post", f"/records/{record}/revisions", body="More", note="more")
    assert status(eve, record) == "shared"

    review = eve.get(f"/records/{record}")["reviews"][0]["id"]
    eve.do("put", f"/reviews/{review}/useful", 403)
    ana.do("put", f"/reviews/{review}/useful")
    assert ana.get(f"/people/{eve.id}")["medals"] == []
    ben.do("put", f"/reviews/{review}/useful")
    assert ana.get(f"/people/{eve.id}")["medals"] == ["careful_reviewer"]


def test_reproduced_and_withdrawn(ana, ben):
    record = ana.record(publish=True)
    attempt = {"same": True, "text": "Same numbers"}
    url = f"/records/{record}/attempts"
    ben.do("post", url, 422, **attempt)  # needs a link to data or code
    ben.do("post", url, link="https://example.org/data", **attempt)
    assert status(ben, record) == "reproduced"
    assert ana.get(f"/people/{ben.id}")["medals"] == ["reproduced"]
    ana.do("post", f"/records/{record}/withdraw", reason="Wrong instrument")
    seen = ben.get(f"/records/{record}")
    assert seen["status"] == "withdrawn"
    assert seen["withdrawn_reason"] == "Wrong instrument"
    assert seen["withdrawn_at"]


def test_changing_your_mind_in_public_gets_a_medal(ana):
    room = ana.room("public")
    ana.do("post", f"/rooms/{room}/answer", text="Yes", sure=60)
    ana.do("post", f"/rooms/{room}/change", text="No", reason="saw a ship")
    answer = ana.get(f"/rooms/{room}")["answers"][0]
    assert answer["text"] == "Yes"  # the first one stays
    assert answer["changes"][0]["text"] == "No"
    assert ana.get(f"/people/{ana.id}")["medals"] == ["changed_my_mind"]


def test_hiding_a_message_is_never_silent(ana, ben):
    room = ana.room("public", question="")
    ben.do("post", f"/rooms/{room}/join")
    ben.do("post", f"/rooms/{room}/messages", text="you idiot")
    number = ana.get(f"/rooms/{room}")["messages"][0]["id"]
    url = f"/rooms/{room}/messages/{number}/hide"
    ben.do("post", url, 403, reason="because I want")
    ana.do("post", url, reason="Attacks a person")
    message = ben.get(f"/rooms/{room}")["messages"][0]
    assert message["text"] == ""
    assert message["hidden_by"]["name"] == "Ana"
    assert message["hidden_reason"] == "Attacks a person"


def test_feed_library_and_notices(ana, ben, eve):
    ben.do("put", f"/people/{ana.id}/follow")
    record = ana.record(publish=True)
    assert "published" in ben.get("/notices")["notices"][0]["text"]
    assert ben.get("/me")["unread"] == 1
    ben.do("post", "/notices/read")
    assert ben.get("/me")["unread"] == 0
    assert [e["what"] for e in ben.get("/feed?following=true")["events"]] == [
        "published"
    ]
    assert eve.get("/feed?following=true")["events"] == []
    assert len(eve.get("/feed")["events"]) == 1
    eve.do("put", f"/records/{record}/saved")
    assert [r["id"] for r in eve.get("/records")["saved"]] == [record]
    eve.do("delete", f"/records/{record}/saved")
    assert eve.get("/records")["saved"] == []


def test_take_everything_and_leave(ana, ben):
    record = ana.record(publish=True)
    ben.do("post", f"/records/{record}/objections", reason=REASON)
    secret = ben.record()
    mine = ben.get("/me/export")
    assert mine["objections"][0]["reason"] == REASON
    assert mine["revisions"][0]["record"] == secret
    ben.do("delete", "/me")
    assert ben.get("/me")["person"] is None
    seen = ana.get(f"/records/{record}")
    assert seen["objections"][0]["person"]["name"] == "Former member"
    assert seen["status"] == "disputed"


def strict_critic(llm, prompt, **_):
    """Six judges say yes, the Critic says no."""
    if "one of seven judges" in prompt:
        return {"content": "Answer: round", "mock": False}
    verdict = "reject" if "As the Critic" in prompt else "approve"
    vote = {"verdict": verdict, "score": 4, "reasoning": "No source."}
    return {"content": json.dumps(vote), "mock": False}


def test_judges_object_but_cannot_change_the_status(ana, ben, monkeypatch):
    monkeypatch.setattr(LLMWrapper, "generate", strict_critic)
    record = ana.record(publish=True)
    ben.do("post", f"/records/{record}/judges", 403)
    judges.ask(ana.id, record).join(20)
    seen = ben.get(f"/records/{record}")
    assert len(seen["votes"]) == 7
    assert [o["judge"] for o in seen["objections"]] == ["Critic"]
    assert seen["status"] == "shared"
    # they read every version once
    ana.do("post", f"/records/{record}/judges", 409)
    # an author can't wave an AI objection away
    number = seen["objections"][0]["id"]
    ana.do("post", f"/objections/{number}/replies", text="Added a source")
    ana.do("post", f"/objections/{number}/close", 403, outcome="answered")
    ben.do("post", f"/objections/{number}/close", outcome="answered")


def test_a_silent_model_is_not_a_vote(ana, monkeypatch):
    monkeypatch.setattr(
        LLMWrapper, "generate", lambda *a, **k: {"content": "", "mock": True}
    )
    record = ana.record()
    judges.ask(ana.id, record).join(20)
    seen = ana.get(f"/records/{record}")
    assert seen["votes"] == []
    assert "no usable answer" in seen["judges_error"]
