"""College reviews, from picking reviewers to the owner's decision."""

import json
import sqlite3

import pytest
from test_network import Person, server  # noqa: F401

from api.routers.conversations import get_store
from core import judge_models
from core.protocol import LLMWrapper
from network import college_judges, colleges, store

ENGINEERING, SCIENCE = "Engineering", "Natural Sciences"
GOOD = {"holds_up": "yes", "text": "I did the numbers again.", "objection": ""}
WRONG = "The two cloudy days are missing."


@pytest.fixture
def people(monkeypatch, tmp_path):
    monkeypatch.setenv("ASCH_CONVERSATIONS_DB", str(tmp_path / "chats.db"))
    monkeypatch.setattr(LLMWrapper, "available", False)
    names = ["Ana", "Ben", "Cleo", "Dan", "Eve", "Finn", "Gus", "Hana"]
    return [Person(name) for name in names]


def start(owner, groups, president=None, **more):
    body = {
        "title": "Basil and light",
        "question": "Does basil grow faster with more light?",
        "body": "Basil grew 2 cm more per week with 4 more hours of light.",
        "colleges": [
            {"name": name, "people": [p.id for p in members]}
            for name, members in groups.items()
        ],
        "president": president and president.id,
        **more,
    }
    return owner.do("post", "/colleges", 201, **body)["id"]


def check(person, review, college=SCIENCE, status=204, **answer):
    body = {"college": college, **GOOD, **answer}
    person.do("post", f"/colleges/{review}/check", status, **body)


def see(person, review, status=200):
    return person.get(f"/colleges/{review}", status)


def steps(person, review):
    return [step["step"] for step in see(person, review)["todo"]]


def texts(person):
    return [notice["text"] for notice in person.get("/notices")["notices"]]


def judge(prompt, **_):
    """All approve. Only the Critic says that the objection holds."""
    if "A reviewer objects" in prompt:
        critic = "You are the Critic" in prompt
        return {"content": "HOLDS\nYes." if critic else "**FAILS**: No."}
    if "one of seven judges" in prompt:
        return {"content": "Answer: yes"}
    return {
        "content": json.dumps(
            {"reasoning": "ok", "verdict": "approve", "score": 8}
        )
    }


def with_judges(monkeypatch, answer=judge):
    monkeypatch.setattr(LLMWrapper, "available", True)
    monkeypatch.setattr(
        LLMWrapper, "generate", lambda self, prompt, **k: answer(prompt, **k)
    )


def checked(people, objection=WRONG):
    """A review where all three people are done. Eve is the president."""
    ana, ben, cleo, dan, eve, *_ = people
    review = start(ana, {SCIENCE: [ben, cleo, dan]}, eve)
    check(ben, review)
    check(cleo, review, holds_up="changes", objection=objection)
    check(dan, review)
    return review


def sum_up(person, review, status=204):
    person.do(
        "post",
        f"/colleges/{review}/summary",
        status,
        agree="The slope is right.",
        disagree="Cleo's point about the clouds.",
    )


def test_from_start_to_decision(people, monkeypatch):
    ana, ben, cleo, dan, eve, *_ = people
    review = checked(people)
    assert steps(eve, review) == ["president"]
    assert steps(ana, review) == []
    assert [p["name"] for p in see(ana, review)["waiting_for"]] == ["Eve"]

    sum_up(ben, review, 403)
    sum_up(eve, review)  # Ollama is off, so the judges have to wait
    seen = see(ana, review)
    assert seen["stage"] == "judges"
    assert "Ollama" in seen["judges_error"]
    assert steps(ana, review) == ["judges"]

    with_judges(monkeypatch)
    judge_models.save({"Evaluator": "qwen3.5:9b"}, "boss")
    college_judges.ask_judges(ana.id, review).join(20)
    seen = see(ana, review)
    assert seen["stage"] == "decision"
    for given in (seen["votes"], seen["objections"][0]["answers"]):
        used = {line["judge"]: line["model"] for line in given}
        assert used.pop("Evaluator") == "qwen3.5:9b"
        assert set(used.values()) == {"llama3"}
    assert seen["judges_error"] == ""
    assert len(seen["votes"]) == 7
    (objection,) = seen["objections"]
    assert objection["text"] == WRONG
    assert [a["judge"] for a in objection["answers"] if a["holds"]] == [
        "Critic"
    ]
    assert len(objection["answers"]) == 7
    assert "The judges voted, you decide: Basil and light" in texts(ana)

    decision = {"decision": "accepted", "reason": "Good enough for now."}
    eve.do("post", f"/colleges/{review}/decide", 403, **decision)
    ana.do("post", f"/colleges/{review}/decide", 204, **decision)
    seen = see(ben, review)
    assert (seen["stage"], seen["reason"]) == (
        "accepted",
        "Good enough for now.",
    )
    assert seen["objections"][0]["text"] == WRONG  # accepted, still there
    assert seen["todo"] == []
    ana.do("post", f"/colleges/{review}/decide", 409, **decision)


def test_checks_are_blind_until_the_college_is_done(people):
    ana, ben, cleo, dan, eve, finn, gus, hana = people
    review = start(
        ana, {SCIENCE: [ben, cleo, dan], ENGINEERING: [finn, gus, hana]}, eve
    )
    check(ben, review, holds_up="no", text="A secret text.", objection=WRONG)
    for person in (ana, cleo, eve, finn):
        seen = json.dumps(see(person, review))
        assert "secret" not in seen and WRONG not in seen
        assert "object" not in " ".join(
            line["text"] for line in see(person, review)["log"]
        )
    assert "A secret text." in json.dumps(see(ben, review))

    check(cleo, review)
    check(dan, review)
    assert "A secret text." in json.dumps(see(cleo, review))
    assert see(ana, review)["objections"][0]["text"] == WRONG
    assert see(ana, review)["stage"] == "checking"  # Engineering isn't done
    assert any("All checks for Natural Sciences" in t for t in texts(ben))
    assert not any("All checks" in t for t in texts(finn))


def test_a_check_is_final_and_a_no_needs_an_objection(people):
    ana, ben, cleo, dan, *_ = people
    review = start(ana, {SCIENCE: [ben, cleo, dan]})
    check(ben, review, status=400, holds_up="no")
    check(ben, review, status=403, college=ENGINEERING)
    check(ben, review)
    check(ben, review, status=409)


def test_only_people_in_it_can_see_it(people):
    ana, ben, cleo, dan, eve, finn, *_ = people
    review = checked(people)
    see(finn, review, 404)
    assert finn.get("/colleges")["reviews"] == []
    check(finn, review, status=404)
    for person in (ana, ben, eve):
        (mine,) = person.get("/colleges")["reviews"]
        assert mine["id"] == review


def test_nobody_checks_their_own_work(people):
    ana, ben, cleo, dan, *_ = people
    groups = {
        "colleges": [{"name": SCIENCE, "people": [ana.id]}],
        "title": "x",
        "question": "x",
        "body": "x",
    }
    ana.do("post", "/colleges", 400, **groups)  # the owner
    groups["colleges"][0]["people"] = [ben.id]
    ana.do("post", "/colleges", 400, **groups, president=ben.id)
    room = ana.room(invite=[cleo], question="")
    cleo.do("post", f"/rooms/{room}/join")
    record = ana.record(room, [cleo])
    groups["colleges"][0]["people"] = [cleo.id]  # an author
    ana.do("post", "/colleges", 400, **groups, record=record)
    ben.do("post", "/colleges", 404, **groups, record=record)
    groups["colleges"][0]["people"] = [dan.id, dan.id]
    ana.do("post", "/colleges", 400, **groups)
    assert ana.get("/colleges")["reviews"] == []  # nothing half saved
    assert texts(dan) == []


def test_one_person_gets_one_place_in_the_whole_review(people):
    ana, ben, cleo, *_ = people
    both = [
        {"name": name, "people": [ben.id]} for name in (SCIENCE, ENGINEERING)
    ]
    text = {"title": "T", "question": "Does it work?", "body": "Some text."}
    ana.do("post", "/colleges", 400, **text, colleges=both)
    assert ana.get("/colleges")["reviews"] == []

    review = start(ana, {SCIENCE: [ben], ENGINEERING: [cleo]})
    places = see(ana, review)["colleges"]
    empty = next(
        place["id"]
        for college in places
        if college["name"] == ENGINEERING
        for place in college["places"]
        if not place["person"]
    )
    url = f"/colleges/{review}/places/{empty}"
    ana.do("put", url, 400, person=ben.id)


def test_the_president_can_download_their_summary(people):
    ana, eve = people[0], people[4]
    review = checked(people)
    sum_up(eve, review)
    for person in (ana, eve):
        mine = person.get("/me/export")["college_summaries"]
        assert [row["review"] for row in mine] == (
            [review] if person is eve else []
        )
    assert mine[0]["agree"] == "The slope is right."


def test_empty_places_and_going_on_without_them(people):
    ana, ben, cleo, dan, eve, *_ = people
    review = start(ana, {SCIENCE: [ben, cleo]}, eve)
    assert steps(ana, review) == ["people"]
    url = f"/colleges/{review}"
    ana.do("post", f"{url}/go-on", 409)  # nobody checked it yet
    cleo.do("post", f"{url}/decline", college=SCIENCE)
    see(cleo, review, 404)
    places = see(ana, review)["colleges"][0]["places"]
    empty = [place for place in places if not place["person"]]
    assert len(empty) == 2
    ben.do("put", f"{url}/places/{empty[0]['id']}", 403, person=dan.id)
    for person in (ana, ben, eve):
        ana.do(
            "put",
            f"{url}/places/{empty[0]['id']}",
            400,
            person=person.id,
        )
    ana.do("put", f"{url}/places/{empty[0]['id']}", person=dan.id)
    check(ben, review)
    assert see(ana, review)["can_go_on"]
    ana.do("post", f"{url}/go-on")
    seen = see(eve, review)
    assert seen["stage"] == "president"
    assert (seen["checks"], seen["places"]) == (1, 1)
    assert [p["skipped"] for p in seen["colleges"][0]["places"]].count(1) == 2
    assert any("without 2 missing" in line["text"] for line in seen["log"])
    check(dan, review, status=409)


def test_the_owner_can_choose_another_president_or_stop(people):
    ana, ben, cleo, dan, eve, finn, *_ = people
    review = checked(people)
    url = f"/colleges/{review}"
    ana.do("put", f"{url}/president", 400, person=ben.id)
    ana.do("put", f"{url}/president", person=finn.id)
    see(eve, review, 404)
    assert steps(finn, review) == ["president"]
    finn.do("post", f"{url}/stop", 403, reason="I want to")
    ana.do("post", f"{url}/stop", reason="Found a mistake myself")
    assert see(ben, review)["stage"] == "stopped"
    sum_up(finn, review, 409)
    ana.do("post", f"{url}/stop", 409, reason="Again")


def test_every_judge_gets_the_same_version(people, monkeypatch):
    votes = []

    def remember(prompt, **_):
        if "on the Asch judge panel" in prompt:
            votes.append(prompt)
        return judge(prompt)

    review = checked(people)
    sum_up(people[4], review)
    with_judges(monkeypatch, remember)
    college_judges.ask_judges(people[0].id, review).join(20)
    with sqlite3.connect(store.path()) as db:
        packet, fingerprint = db.execute(
            "SELECT packet, fingerprint FROM college_reviews"
        ).fetchone()
        given = db.execute("SELECT DISTINCT fingerprint FROM college_votes")
        assert given.fetchall() == [(fingerprint,)]
    assert len(votes) == 7
    assert all(packet in prompt for prompt in votes)
    for part in (WRONG, "The slope is right.", "about the clouds", "Basil"):
        assert part in packet
    for name in ("Ben", "Dan"):  # the judges don't need names
        assert name not in packet


def test_silent_judges_are_asked_again(people, monkeypatch):
    review = checked(people)
    sum_up(people[4], review)
    asked = []

    def shy(prompt, **_):
        asked.append(prompt)
        if "A reviewer objects" in prompt and "You are the Critic" in prompt:
            return {"content": "I would rather not say."}
        return judge(prompt)

    with_judges(monkeypatch, shy)
    college_judges.ask_judges(people[0].id, review).join(20)
    seen = see(people[0], review)
    assert seen["stage"] == "judges"  # an objection without all answers
    assert seen["votes"] == []
    assert len(seen["objections"][0]["answers"]) == 6
    assert "Ask again" in seen["judges_error"]
    with_judges(monkeypatch)
    college_judges.ask_judges(people[0].id, review).join(20)
    assert see(people[0], review)["stage"] == "decision"


def test_stopping_while_the_judges_think(people, monkeypatch):
    ana = people[0]
    review = checked(people)
    sum_up(people[4], review)
    stopped = []

    def slow(prompt, **_):
        if not stopped:
            stopped.append(1)
            ana.do("post", f"/colleges/{review}/stop", reason="Never mind")
        return judge(prompt)

    with_judges(monkeypatch, slow)
    college_judges.ask_judges(ana.id, review).join(20)
    seen = see(ana, review)
    assert seen["stage"] == "stopped"
    assert seen["votes"] == [] and seen["judges_error"] == ""


@pytest.mark.parametrize(
    "text, expected",
    [
        ("HOLDS\nBecause.", (True, "Because.")),
        ("**Fails.** It's fine.", (False, "It's fine.")),
        ("HOLDS", None),
        ("It holds because", None),
        ("", None),
    ],
)
def test_read_answer(text, expected):
    assert college_judges.read_answer(text) == expected


def test_only_models_that_passed_review(people, monkeypatch):
    ana, ben, *_ = people
    review = start(ana, {SCIENCE: [ben], ENGINEERING: []})
    url = f"/colleges/{review}"
    # update the docs when this changes
    assert list(judge_models.PASSED) == ["qwen3.5:9b", "llama3.1:8b"]
    here = ["a-huge-new-model:900b"]
    monkeypatch.setattr(judge_models, "installed", lambda: here)
    assert see(ana, review)["ai_reviewer"] == ""
    ana.do("post", f"{url}/ai", 409)

    def answer(prompt, model, **_):
        assert model == "llama3.1:8b"
        said = {"text": "I checked the slope.", "holds_up": "yes"}
        return {"content": json.dumps(said)}

    with_judges(monkeypatch, answer)
    here.append("llama3.1:8b")
    assert "24 of 50" in see(ana, review)["ai_note"]
    assert see(ben, review)["ai_reviewer"] == ""  # it's not Ben's review
    for _ in range(2):  # the second time changes nothing
        college_judges.fill_places(ana.id, review).join(20)
        places = [
            [place["model"] for place in college["places"]]
            for college in see(ana, review)["colleges"]
        ]
        model = "llama3.1:8b"
        assert places == [[None, model, None], [model, None, None]]


def test_the_log_notices_changes(people):
    review = checked(people)
    assert see(people[0], review)["intact"]
    with sqlite3.connect(store.path()) as db:
        db.execute("UPDATE college_log SET text = 'nothing' WHERE id = 2")
    assert not see(people[0], review)["intact"]


def test_leaving_gives_back_places(people):
    ana, ben, cleo, dan, eve, *_ = people
    review = start(ana, {SCIENCE: [ben, cleo, dan]}, eve)
    check(ben, review)
    for person in (ben, cleo, eve):
        person.do("delete", "/me")
    seen = see(ana, review)
    names = [p["person"] and p["person"]["name"] for p in places_in(seen)]
    assert names == ["Former member", None, "Dan"]
    assert seen["president"]["name"] == "Ana"
    assert "Cleo" not in json.dumps(seen)
    ana.do("delete", "/me")
    assert see(dan, review)["stage"] == "stopped"


def places_in(seen):
    return seen["colleges"][0]["places"]


def chat_with_agents(owner):
    chats = get_store()
    chat = chats.create(owner, "Basil")["id"]
    with chats.connect() as db:
        for number, (role, text) in enumerate(
            [("user", "Does light help basil?"), ("assistant", "Yes.")], 1
        ):
            db.execute(
                "INSERT INTO messages(id, conversation_id, role, content, "
                "created_at) VALUES (?, ?, ?, ?, ?)",
                (f"m{number}", chat, role, text, number),
            )
    agent = {"name": "StatisticianAgent", "summary": "n is only 12"}
    chats.emit(chat, "agent.completed", {**agent, "run_id": "old"})
    agent["summary"] = "The slope is real, n is 40"
    chats.emit(chat, "agent.completed", {**agent, "run_id": "r"})
    chats.emit(chat, "message.finished", {"id": "m2", "run_id": "r"})
    document = chats.create_artifact(owner, chat, "m2", "Brief", "Yes.")
    return {"chat": chat, "document": document["id"]}


def test_agents_work_comes_from_the_chat(people):
    ana, ben, *_ = people
    source = chat_with_agents("ana")
    (document,) = ana.get("/colleges/options")["documents"]
    assert document["chat_title"] == "Basil"
    assert ben.get("/colleges/options")["documents"] == []
    ben.do("post", "/colleges/work", 404, **source)
    work = ana.do("post", "/colleges/work", 200, **source)
    assert work["question"] == "Does light help basil?"
    (part,) = work["parts"]
    assert part == {
        "agent": "StatisticianAgent",
        "college": "Data & Analytics",
        "text": "The slope is real, n is 40",
    }
    fit = ana.do("post", "/colleges/fit", 200, text="basil", **source)
    assert fit["colleges"] == ["Data & Analytics"]
    review = start(
        ana, {"Data & Analytics": [ben]}, parts=[{"text": "made up"}], **source
    )
    assert see(ben, review)["colleges"][0]["parts"] == [part]


def test_suggestions(people):
    ana, *_ = people
    fit = ana.do("post", "/colleges/fit", 200, text="quantum physics")
    assert fit["colleges"][0] in (SCIENCE, "Esoteric")
    everyone = [p["id"] for group in fit["people"].values() for p in group]
    assert everyone and ana.id not in everyone
    assert len(everyone) == len(set(everyone))
    assert colleges.suggest("zzz") == ["Advanced Research"]
    assert len(colleges.COLLEGES) == 14
