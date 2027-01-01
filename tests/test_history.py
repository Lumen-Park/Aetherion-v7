"""Task history, live judge panel votes and workspace rules in queued tasks."""

import json
import re
from pathlib import Path

import pytest
from fake_redis import FakeRedis
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from agents.colleges.all_colleges import AGENT_REGISTRY
from agents.council.council import JudgePanel
from agents.governance.curator import Curator
from agents.governance.meta_orchestrator import MetaOrchestrator
from api import main
from api.routers import overview, tasks
from api.routers.tasks import TaskResponse
from api.tasks import celery_tasks, history, redis_state
from core.auth import SHARED_WORKSPACES
from core.task_state import TaskContext, TaskState
from core.workspace import DEFAULT_CONSTITUTION, WorkspaceManager

ADMIN = {"role": "admin", "sub": "boss"}
SAM = {"role": "operator", "sub": "sam"}
ALEX = {"role": "operator", "sub": "alex"}


@pytest.fixture
def store(monkeypatch):
    fake = FakeRedis()
    monkeypatch.setattr(history, "redis_client", fake)
    monkeypatch.setattr(tasks, "redis_client", fake)
    return fake


def test_people_only_see_their_own_tasks(store):
    history.add("1", "secret plan", "code", "default", "sam")
    assert [t["task_id"] for t in history.visible_to(SAM)] == ["1"]
    assert history.visible_to(ALEX) == []
    assert history.visible_to({"role": "operator"}) == []
    assert len(history.visible_to(ADMIN)) == 1
    assert "owner" not in history.visible_to(ADMIN)[0]


def test_status_follows_the_pipeline(store):
    history.add("1", "goal", "code", "default", "sam")
    history.update("1", "DEVELOPING")
    assert history.get("1")["status"] == "running"
    history.update("1", "HUMAN_REVIEW", {"verdict": "APPROVED", "score": 8})
    entry = history.get("1")
    assert (entry["status"], entry["score"]) == ("review", 8)
    assert history.per_day([entry])[-1]["finished"] == 1


def test_dead_tasks_dont_run_forever(store, monkeypatch):
    history.add("1", "goal", "code", "default", "sam")
    history.update("1", "DEVELOPING")
    later = history.time.time() + history.STALLED_AFTER + 1
    monkeypatch.setattr(history.time, "time", lambda: later)
    assert history.visible_to(SAM)[0]["status"] == "failed"


def test_old_tasks_are_dropped(store, monkeypatch):
    monkeypatch.setattr(history, "MAX_TASKS", 2)
    for number in range(4):
        history.add(str(number), "goal", "code", "default", "sam")
    assert [t["task_id"] for t in history.visible_to(SAM)] == ["3", "2"]


def test_deleting_a_workspace_deletes_its_tasks(store):
    history.add("1", "goal", "code", "team", "sam")
    history.add("2", "goal", "code", "default", "sam")
    history.LiveCouncil("1", "goal", "sam").start(["Critic"])
    history.forget_workspace("team")
    assert [t["task_id"] for t in history.visible_to(SAM)] == ["2"]
    assert history.latest_session(SAM) is None


def test_votes_arrive_one_by_one(store):
    live = history.LiveCouncil("1", "goal", "sam")
    rules = json.loads(json.dumps(DEFAULT_CONSTITUTION))
    rules["judges"]["Critic"]["enabled"] = False
    JudgePanel().deliberate("x = 1", "goal", constitution=rules, live=live)
    sent = [json.loads(message) for message in store.published]
    assert [len(s["votes"]) for s in sent] == [0, 1, 2, 3, 4, 5, 6, 6]
    assert "Critic" not in sent[0]["judges"]
    assert sent[-1]["verdict"]["verdict"]
    assert history.latest_session(SAM)["task_id"] == "1"
    assert history.latest_session(ALEX) is None


def test_custom_judge_prompt_is_used(monkeypatch):
    council = JudgePanel()
    prompts = []

    def generate(prompt, **kwargs):
        prompts.append(prompt)
        return {"content": "{}", "confidence": 1}

    monkeypatch.setattr(council.llm, "generate", generate)
    rules = {"judges": {"Critic": {"prompt": "Only count the commas."}}}
    council.deliberate("x", "goal", constitution=rules)
    used = [p for p in prompts if "Only count the commas." in p]
    assert len(used) == 1
    assert '"approve", "reject"' in used[0]  # still told how to answer


def test_curator_never_picks_disabled_agents(monkeypatch):
    curator = Curator()
    reply = {"content": '["PhysicistAgent"]'}
    monkeypatch.setattr(curator.llm, "generate", lambda prompt: reply)
    only = {name: name == "ChemistAgent" for name in AGENT_REGISTRY}
    curator.set_enabled_agents(only)
    assert curator.select_experts("physics") == ["ChemistAgent"]
    curator.set_enabled_agents({name: False for name in AGENT_REGISTRY})
    assert curator.select_experts("physics") == []


def test_queued_task_uses_the_workspace(monkeypatch, tmp_path):
    monkeypatch.chdir(tmp_path)
    workspaces = WorkspaceManager()
    workspaces.create_workspace("team")
    workspaces.update_constitution("team", {"judges": {}, "thresholds": {}})
    workspaces.update_enabled_agents("team", {"ChemistAgent": False})
    orchestrator = celery_tasks.build_orchestrator("team")
    assert orchestrator.workspace_constitution["judges"] == {}
    curator = orchestrator._get_curator()
    assert curator.enabled_agents == {"ChemistAgent": False}


# ---------------------------------------------------------------------------
# API
# ---------------------------------------------------------------------------
@pytest.fixture
def client(monkeypatch, store):
    monkeypatch.setenv("ASCH_REQUIRE_AUTH", "true")
    monkeypatch.setenv(
        "ASCH_API_KEYS", "sam-key:operator:team,alex-key:operator,boss:admin"
    )
    monkeypatch.setattr(overview, "worker_is_online", lambda: True)
    return TestClient(main.app)


def key(name):
    return {"Authorization": f"Bearer {name}"}


def test_launching_saves_the_task(client, monkeypatch):
    sent = []
    monkeypatch.setattr(
        tasks.run_pipeline_task,
        "apply_async",
        lambda args, task_id: sent.append((args, task_id)),
    )
    body = {"goal": "add numbers", "workspace_id": "team"}
    made = client.post(
        "/api/tasks/pipeline", json=body, headers=key("sam-key")
    )
    task_id = made.json()["task_id"]
    assert sent[0][1] == task_id
    assert sent[0][0][-1] == "team"

    mine = client.get("/api/tasks", headers=key("sam-key")).json()["tasks"]
    assert mine[0]["goal"] == "add numbers"
    assert client.get("/api/tasks", headers=key("alex-key")).json() == {
        "tasks": []
    }
    url = f"/api/tasks/pipeline/{task_id}"
    assert client.get(url, headers=key("alex-key")).status_code == 404

    page = client.get("/api/overview", headers=key("sam-key")).json()
    assert page["counts"]["queued"] == 1
    assert page["agents"] == 74
    assert len(page["per_day"]) == 14


def test_an_old_task_can_still_ask_for_a_decision(client, store):
    for n in range(8):
        history.add(str(n), "goal", "code", "default", "sam")
    history.update("0", "HUMAN_REVIEW")
    page = client.get("/api/overview", headers=key("boss")).json()
    assert page["waiting"] == ["0"]


def test_task_details(client, store, monkeypatch):
    job = TaskResponse(task_id="1", status="completed", result="x = 1")
    monkeypatch.setattr(tasks, "read_status", lambda task, task_id: job)
    history.add("1", "goal", "code", "default", "sam")
    history.LiveCouncil("1", "goal", "sam").start(["Critic"])
    details = client.get("/api/tasks/1", headers=key("boss")).json()
    assert details["result"] == "x = 1"
    assert details["council"]["judges"] == ["Critic"]
    assert "owner" not in details and "owner" not in details["council"]
    assert (
        client.get("/api/tasks/1", headers=key("sam-key")).status_code == 404
    )
    assert client.get("/api/tasks/2", headers=key("boss")).status_code == 404


@pytest.mark.parametrize(
    "decision, status", [("approve", "approved"), ("reject", "rejected")]
)
def test_you_have_the_last_word(
    client, store, monkeypatch, tmp_path, decision, status
):
    monkeypatch.chdir(tmp_path)  # the orchestrator opens its database here
    monkeypatch.setattr(redis_state, "redis_client", store)
    monkeypatch.setattr(
        MetaOrchestrator, "_store_successful_output", lambda self, ctx: None
    )
    history.add("1", "goal", "code", "default", "sam")
    waiting = TaskContext("1", TaskState.HUMAN_REVIEW, "goal")
    redis_state.RedisStateManager.save("1", waiting)
    url = f"/api/tasks/override/1?reason=checked&decision={decision}"
    assert client.post(url, headers=key("sam-key")).status_code == 403
    assert client.post(url, headers=key("boss")).status_code == 200
    assert history.get("1")["status"] == status
    assert (
        client.post(url, headers=key("boss")).status_code == 404
    )  # only once


@pytest.mark.parametrize("kind", ["pipeline", "lab"])
def test_you_need_access_to_a_workspace(client, store, monkeypatch, kind):
    monkeypatch.setenv("ASCH_JWT_SECRET", "x" * 40)
    sent = []
    for task in (tasks.run_pipeline_task, tasks.run_lab_task):
        monkeypatch.setattr(
            task, "apply_async", lambda args, task_id: sent.append(args)
        )

    def launch(name, workspace):
        body = {"goal": "x", "workspace_id": workspace}
        url = f"/api/tasks/{kind}"
        return client.post(url, json=body, headers=key(name)).status_code

    assert launch("alex-key", "team") == 403
    assert launch("sam-key", "other") == 403
    assert sent == [] and history.visible_to(ADMIN) == []
    assert launch("alex-key", "default") == 200
    assert launch("alex-key", "personal") == 200  # what the apps send
    assert launch("sam-key", "team") == 200
    assert launch("boss", "other") == 200

    # the dashboard swaps the key for a login token first
    def login(name):
        answer = client.post("/api/auth/login", json={"api_key": name})
        return answer.json()["access_token"]

    assert launch(login("sam-key"), "team") == 200
    assert launch(login("alex-key"), "team") == 403
    assert launch(login("alex-key"), "personal") == 200


def test_everyone_can_use_the_workspace_the_apps_use():
    root = Path(__file__).parents[1]
    login = (root / "dashboard/src/components/Login.jsx").read_text("utf-8")
    phone = (root / "asch-mobile/src/api/client.js").read_text("utf-8")
    used = re.findall(
        r"""(?:workspace: |WORKSPACE = )["']([\w-]+)["']""", login + phone
    )
    assert used and set(used) <= {*SHARED_WORKSPACES, "asch-prime"}


def test_bad_workspace_in_a_task(client):
    body = {"goal": "x", "workspace_id": "../etc"}
    response = client.post(
        "/api/tasks/pipeline", json=body, headers=key("boss")
    )
    assert response.status_code == 422


@pytest.mark.parametrize("message", [{"token": "wrong"}, {}, []])
def test_live_votes_need_a_login(client, message):
    with client.websocket_connect("/api/ws/deliberation") as socket:
        socket.send_json(message)
        with pytest.raises(WebSocketDisconnect) as closed:
            socket.receive_json()
    assert closed.value.code == 4401


@pytest.mark.parametrize(
    "change",
    [
        {"judges": {"Critic": {"enabled": False}}},
        {"thresholds": {"approved": 4, "revision": 6}},
        {"thresholds": {}},
    ],
)
def test_broken_constitutions_are_refused(client, change):
    body = {**DEFAULT_CONSTITUTION, **change}
    url = "/api/constitution/team"
    assert client.put(url, json=body, headers=key("boss")).status_code == 422
