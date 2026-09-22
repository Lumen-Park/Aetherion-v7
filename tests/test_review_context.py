import asyncio
import json
import time
import uuid
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient

from api.routers import reviews as routes
from api.routers.conversations import (
    ArtifactUpdate,
    ConversationStore,
    get_store,
    owner_id,
)
from api.workspace import runtime
from api.workspace_app import app
from core.auth import AuthManager
from domains.physics_math import domain_pack
from evaluation.harness import evaluate, grade
from institution.context import ContextMemory
from institution.planning import create_plan
from institution.reviews import ReviewError, ReviewStore, digest


@pytest.fixture
def storage(tmp_path):
    base = ConversationStore(str(tmp_path / "reviews.db"))
    conversation = base.create("alice", "Physics review")
    artifact = base.create_artifact(
        "alice",
        conversation["id"],
        str(uuid.uuid4()),
        "A proof",
        "# Assumptions\nEvidence is required.",
    )
    return base, conversation, artifact, ReviewStore(base)


def create(storage, domain="physics_math"):
    _, conversation, artifact, store = storage
    return store.create("alice", conversation["id"], artifact["id"], 1, domain)


def act(store, state, action, data=None, actor="alice"):
    return store.apply(
        state["id"],
        actor,
        action,
        state["version"],
        data or {},
        str(uuid.uuid4()),
    )


def completed_review(storage):
    state, store = create(storage), storage[3]
    state = act(store, state, "start")
    for q in state["questions"]:
        state = act(
            store,
            state,
            "answer",
            {
                "question_id": q["id"],
                "text": "Assumptions and evidence are disclosed.",
            },
        )
    state = act(store, state, "deliberate")
    for seat in state["pack"]["seats"]:
        store.record_vote(
            state["id"],
            {
                "seat": seat["id"],
                "verdict": "accept",
                "confidence": 0.7,
                "scores": {},
                "summary": "Advisory only",
            },
        )
    return store.get(state["id"], "alice")


def test_review_roles_isolate_observers_and_reject_unknown_readers(storage):
    store = storage[3]
    state = create(storage)
    with pytest.raises(ReviewError, match="not found"):
        store.get(state["id"], "mallory")
    state = act(
        store, state, "invite", {"identity": "bob", "role": "observer"}
    )
    assert store.get(state["id"], "bob")["status"] == "DRAFT"
    with pytest.raises(ReviewError) as failure:
        act(store, state, "start", actor="bob")
    assert failure.value.status == 403
    assert store.list("mallory") == []


def test_stale_actions_and_reused_request_ids_fail_closed(storage):
    store, state = storage[3], create(storage)
    request_id = str(uuid.uuid4())
    updated = store.apply(state["id"], "alice", "start", 1, {}, request_id)
    assert (
        store.apply(state["id"], "alice", "start", 1, {}, request_id)
        == updated
    )
    with pytest.raises(ReviewError):
        store.apply(
            state["id"], "alice", "start", 1, {"different": True}, request_id
        )
    with pytest.raises(ReviewError):
        act(store, state, "start")


def test_seven_answers_gate_deliberation_and_votes_never_approve(storage):
    store = storage[3]
    state = act(store, create(storage), "start")
    assert len(state["questions"]) == 7
    with pytest.raises(ReviewError):
        act(store, state, "deliberate")
    done = completed_review(storage)
    assert done["status"] == "AWAITING_HUMAN"
    assert done["decision"] is None
    approved = act(store, done, "approve")
    assert approved["status"] == "APPROVED"
    assert approved["decision"]["document_hash"] == done["document_hash"]
    with pytest.raises(ReviewError):
        act(store, approved, "reject")


def test_changed_document_cannot_be_approved_under_old_review(storage):
    base, conversation, artifact, store = storage
    state = completed_review(storage)
    base.update_artifact(
        "alice",
        conversation["id"],
        artifact["id"],
        ArtifactUpdate(title="A proof", content="changed", revision=1),
    )
    with pytest.raises(ReviewError, match="source document changed"):
        act(store, state, "approve")


def test_audit_chain_covers_every_event_and_detects_changed_payload(storage):
    store = storage[3]
    state = act(store, create(storage), "start")
    events = store.events(state["id"], "alice")
    previous = "0" * 64
    for event in events:
        assert event["previous_hash"] == previous
        fields = {
            key: event[key]
            for key in ("sequence", "event", "payload", "previous_hash")
        }
        fields["review_id"] = state["id"]
        assert digest(fields) == event["hash"]
        fields["payload"] = {"changed": True}
        assert digest(fields) != event["hash"]
        previous = event["hash"]


def test_schedule_validates_timezone_future_and_quick_duration(storage):
    store, state = storage[3], create(storage)
    for when in (
        "not-a-date",
        "2026-01-01T10:00",
        "2020-01-01T10:00:00+00:00",
    ):
        with pytest.raises(ReviewError):
            act(store, state, "schedule", {"at": when})
    state = act(
        store,
        state,
        "schedule",
        {
            "at": (
                datetime.now(timezone.utc) + timedelta(hours=2)
            ).isoformat(),
            "kind": "quick",
        },
    )
    assert state["schedule"]["minutes"] == 5
    with pytest.raises(ReviewError, match="not due"):
        act(store, state, "start")


def test_memory_ttl_scoping_verified_facts_budget_and_forgetting(
    storage, monkeypatch
):
    base, conversation, _, _ = storage
    memory = ContextMemory(base, capacity=2, ttl=10)
    memory.put_working("alice", "task", "secret")
    assert memory.get_working("bob", "task") is None
    clock = time.monotonic()
    monkeypatch.setattr(
        "institution.context.time.monotonic", lambda: clock + 11
    )
    assert memory.get_working("alice", "task") is None
    fact = memory.fact(
        "alice", "proof", "requires", "compactness", "manuscript", True
    )
    memory.fact(
        "alice", "proof", "requires", "unverified result", "model", False
    )
    memory.fact("bob", "proof", "requires", "private result", "private", True)
    memory.episode(
        "alice",
        conversation["id"],
        "proof review needs more evidence",
        "revise",
    )
    packet = memory.assemble("alice", "task", "proof", budget=250)
    assert packet["characters"] <= 250
    assert "unverified result" not in json.dumps(packet)
    assert "private result" not in json.dumps(packet)
    assert not memory.forget("bob", fact["id"])
    assert memory.forget("alice", fact["id"])
    base.delete("alice", conversation["id"])
    assert memory.inspect("alice")["episodes"] == []


def test_domain_roles_and_plans_have_consistent_dependencies():
    assert len(domain_pack("physics_math")["seats"]) == 7
    assert domain_pack("pure_math")["seats"][0]["role"] == "Algebraist"
    assert all(
        value == "not_connected"
        for value in domain_pack("pure_math")["tools"].values()
    )
    plan = create_plan("Review a mathematical physics model")
    seen = set()
    for step in plan["steps"]:
        assert set(step["depends_on"]) <= seen
        seen.add(step["id"])


def test_revocation_pause_and_invalid_inputs(storage):
    store, state = storage[3], create(storage)
    state = act(
        store, state, "invite", {"identity": "bob", "role": "observer"}
    )
    state = act(store, state, "revoke", {"identity": "bob"})
    with pytest.raises(ReviewError):
        store.get(state["id"], "bob")
    for action, data in (
        ("invite", {"identity": []}),
        ("schedule", {"at": None}),
    ):
        with pytest.raises(ReviewError) as failure:
            act(store, state, action, data)
        assert failure.value.status == 422
    state = act(store, state, "start")
    for q in state["questions"]:
        state = act(
            store,
            state,
            "answer",
            {"question_id": q["id"], "text": "Evidence"},
        )
    state = act(store, state, "deliberate")
    state = act(store, state, "pause")
    store.record_vote(state["id"], {"seat": "1", "verdict": "accept"})
    assert store.get(state["id"], "alice")["votes"] == []
    assert all(q["answer"] for q in state["questions"])


def test_structured_model_review_waits_for_human(storage, monkeypatch):
    state, store = create(storage), storage[3]
    state = act(store, state, "start")
    for q in state["questions"]:
        state = act(
            store,
            state,
            "answer",
            {"question_id": q["id"], "text": "Evidence"},
        )
    state = act(store, state, "deliberate")

    async def valid(messages):
        yield json.dumps(
            {
                "verdict": "minor_revision",
                "confidence": 0.7,
                "summary": "Check assumptions.",
                "scores": {key: 3 for key in state["pack"]["rubric"]},
            }
        )

    monkeypatch.setattr(runtime, "tokens", valid)
    asyncio.run(routes.deliberate(store, state))
    final = store.get(state["id"], "alice")
    assert final["status"] == "AWAITING_HUMAN"
    assert len(final["votes"]) == 7
    assert final["decision"] is None


def test_evaluation_records_failures_and_all_seed_consistency():
    async def executor(prompt, configuration, seed):
        if seed == 3:
            raise TimeoutError()
        return {
            "output": '{"answer":391}',
            "input_tokens": 10,
            "output_tokens": 5,
        }

    report = asyncio.run(
        evaluate(
            [{"id": "math", "prompt": "17*23", "expected": {"answer": 391}}],
            [{"model": "fixture"}],
            [1, 2, 3],
            executor,
        )
    )
    assert report["summaries"][0]["accuracy"] == 2 / 3
    assert report["summaries"][0]["all_seeds_pass_rate"] == 0
    assert report["runs"][2]["error"] == "TimeoutError"
    assert all(len(item["trace_hash"]) == 64 for item in report["runs"])
    assert not grade('{"answer":true}', {"answer": 1})


def test_authenticated_review_api_and_model_failure_preserve_answers(
    tmp_path, monkeypatch
):
    monkeypatch.setenv("AETHERION_REQUIRE_AUTH", "true")
    monkeypatch.setenv(
        "AETHERION_API_KEYS", "alice:operator,bob:operator,reader:viewer"
    )
    monkeypatch.setenv("AETHERION_JWT_SECRET", "test-secret-" * 6)
    monkeypatch.setenv("AETHERION_CONVERSATIONS_DB", str(tmp_path / "api.db"))
    headers = {"Authorization": "Bearer alice"}

    async def broken(messages):
        yield "not json"

    monkeypatch.setattr(runtime, "tokens", broken)
    with TestClient(app) as client:
        base = get_store()
        owner = owner_id(AuthManager().verify_api_key("alice"))
        conversation = base.create(owner, "Review")
        artifact = base.create_artifact(
            owner, conversation["id"], str(uuid.uuid4()), "Paper", "Evidence"
        )
        response = client.post(
            "/api/reviews",
            headers=headers,
            json={
                "conversation_id": conversation["id"],
                "artifact_id": artifact["id"],
                "revision": 1,
            },
        )
        assert response.status_code == 201
        state = response.json()
        assert (
            client.get(
                "/api/reviews/" + state["id"],
                headers={"Authorization": "Bearer bob"},
            ).status_code
            == 404
        )
        assert client.get("/api/reviews/" + state["id"]).status_code == 401
        store = routes.reviews()
        state = act(store, state, "start", actor=owner)
        for question in state["questions"]:
            state = act(
                store,
                state,
                "answer",
                {
                    "question_id": question["id"],
                    "text": "Disclosed assumptions",
                },
                actor=owner,
            )
        response = client.post(
            f"/api/reviews/{state['id']}/actions",
            headers=headers,
            json={
                "action": "deliberate",
                "version": state["version"],
                "request_id": str(uuid.uuid4()),
            },
        )
        assert response.status_code == 200
        for _ in range(100):
            result = client.get(
                "/api/reviews/" + state["id"], headers=headers
            ).json()
            if result["status"] == "QUESTIONS":
                break
            time.sleep(0.01)
        assert result["status"] == "QUESTIONS"
        assert all(q["answer"] for q in result["questions"])
        assert result["votes"] == []
        assert result["decision"] is None
