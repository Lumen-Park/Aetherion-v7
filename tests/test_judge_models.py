"""A different model for each judge."""

import json
import threading

import pytest
from fake_ollama import make_server
from fastapi.testclient import TestClient

from agents.council.council import JudgePanel
from api import main
from core import judge_models
from core.protocol import LLMWrapper

URL = "/api/council/models"
ODD = {"Evaluator": "qwen3.5:9b"}


@pytest.fixture
def ollama(monkeypatch):
    server = make_server()
    threading.Thread(target=server.serve_forever, daemon=True).start()
    monkeypatch.setenv("OLLAMA_HOST", f"127.0.0.1:{server.server_port}")
    monkeypatch.setenv("ASCH_TEST_MODE", "false")
    yield server
    server.shutdown()
    server.server_close()


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setenv("ASCH_REQUIRE_AUTH", "true")
    monkeypatch.setenv("ASCH_API_KEYS", "boss:admin,sam:viewer")
    return TestClient(main.app)


def key(name):
    return {"Authorization": f"Bearer {name}"}


def test_choosing_a_model(client, ollama):
    boss = key("boss")
    before = client.get(URL, headers=boss).json()
    assert before["installed"] == ["llama3", "llama3.1:8b", "qwen3.5:9b"]
    assert before["default"] == "llama3" and before["can_edit"]
    assert set(before["judges"].values()) == {""}

    saved = client.put(URL, headers=boss, json={"judges": ODD}).json()
    assert saved["judges"]["Evaluator"] == "qwen3.5:9b"
    assert judge_models.chosen() == ODD
    client.put(URL, headers=boss, json={"judges": {"Evaluator": ""}})
    assert judge_models.chosen() == {}
    log = judge_models.FILE.with_name("judge_models_audit.jsonl")
    entries = [json.loads(line) for line in log.read_text().splitlines()]
    assert [entry["new"] for entry in entries] == [ODD, {}]


def test_the_chat_can_have_its_own_server_and_model(
    client, ollama, monkeypatch
):
    monkeypatch.setenv("OLLAMA_BASE_URL", judge_models.ollama_url())
    monkeypatch.setenv("OLLAMA_HOST", "127.0.0.1:1")
    monkeypatch.setenv("ASCH_CHAT_MODEL", "qwen3.5:9b")
    answer = client.get(URL, headers=key("boss")).json()
    assert "llama3" in answer["installed"]
    assert answer["default"] == "llama3"
    assert answer["chat_default"] == "qwen3.5:9b"


def test_only_admins_choose(client, ollama):
    sam = key("sam")
    assert not client.get(URL, headers=sam).json()["can_edit"]
    refused = client.put(URL, headers=sam, json={"judges": ODD})
    assert refused.status_code == 403
    assert client.get(URL).status_code == 401


@pytest.mark.parametrize(
    "judges, status",
    [
        ({"Evaluator": "not-here:1b"}, 409),
        ({"Evaluator": "nomic-embed-text"}, 409),
        ({"Nobody": "llama3"}, 422),
    ],
)
def test_wrong_choices(client, ollama, judges, status):
    boss = key("boss")
    answer = client.put(URL, headers=boss, json={"judges": judges})
    assert answer.status_code == status
    assert judge_models.chosen() == {}


def test_every_vote_says_which_model_it_was(ollama):
    judge_models.save(ODD, "boss")
    panel = JudgePanel(LLMWrapper(), judge_models.ready())
    votes = panel.deliberate("a + b", "Add two numbers")["votes"]
    used = {vote["agent"]: vote["model"] for vote in votes}
    assert used.pop("Evaluator") == "qwen3.5:9b"
    assert set(used.values()) == {"llama3"}

    asked = [r for r in ollama.requests if r["model"] == "qwen3.5:9b"]
    assert len(asked) == 2  # its own answer, then the vote
    assert all(r["think"] is False for r in asked)


def test_a_missing_model_is_an_error_not_a_vote(ollama):
    judge_models.save({"Critic": "deleted:7b"}, "boss")
    with pytest.raises(judge_models.ModelMissing, match="ollama pull deleted"):
        judge_models.ready()
    # a judge who doesn't vote can't stop the others
    assert judge_models.ready({"Critic": {"enabled": False}}) == {}


def test_a_task_with_a_missing_model_never_starts(client, ollama):
    judge_models.save({"Critic": "deleted:7b"}, "boss")
    answer = client.post(
        "/api/tasks/pipeline",
        headers=key("boss"),
        json={"goal": "Add two numbers"},
    )
    assert answer.status_code == 409
    assert "deleted:7b" in answer.json()["detail"]


def test_the_best_passed_model_reviews(ollama, monkeypatch):
    assert judge_models.reviewer() == "qwen3.5:9b"
    monkeypatch.setenv("OLLAMA_HOST", "127.0.0.1:1")
    assert judge_models.installed() is None
    assert judge_models.reviewer() == ""
