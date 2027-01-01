"""Runs the real pipeline against a fake Ollama server, start to finish."""

import threading

import pytest

from agents.colleges.all_colleges import (
    AGENT_REGISTRY,
    COLLEGE_MAPPING,
    get_agent,
)
from agents.governance.meta_orchestrator import MetaOrchestrator
from agents.pipeline.pipeline_agents import Debugger, Partner, Tester
from core.memory import KnowledgeGraph
from core.protocol import LLMWrapper
from core.task_state import TaskState
from fake_ollama import make_server
from utils.sandbox import SandboxExecutor


@pytest.fixture
def ollama_server(monkeypatch):
    server = make_server()
    threading.Thread(target=server.serve_forever, daemon=True).start()
    monkeypatch.delenv("AETHERION_TEST_MODE")
    monkeypatch.setenv(
        "OLLAMA_HOST", f"http://127.0.0.1:{server.server_port}"
    )
    yield server
    server.shutdown()
    server.server_close()


@pytest.fixture
def orchestrator(monkeypatch, tmp_path):
    monkeypatch.chdir(tmp_path)
    # the real one downloads an 80 MB embedding model, not needed here
    monkeypatch.setattr(
        KnowledgeGraph, "get_relevant_context", lambda self, query: ""
    )
    monkeypatch.setattr(
        MetaOrchestrator, "_check_cognitive_load", lambda self: False
    )
    monkeypatch.setattr(SandboxExecutor, "available", lambda self: False)
    return MetaOrchestrator


def test_every_agent_is_registered():
    listed = {name for names in COLLEGE_MAPPING.values() for name in names}
    assert len(AGENT_REGISTRY) == 74
    assert set(AGENT_REGISTRY) == listed


def test_agent_answers_using_configured_model(ollama_server, monkeypatch):
    monkeypatch.setenv("OLLAMA_MODEL", "my-model")
    result = get_agent("PhysicistAgent").analyze("Is this possible?")
    assert result["assessment"] == "Looks fine"
    assert ollama_server.requests[-1]["model"] == "my-model"


@pytest.mark.parametrize("mode", [None, "pipeline", "code", "standard"])
def test_code_modes_reach_human_review(ollama_server, orchestrator, mode):
    ctx = orchestrator().execute("Write a function that adds", mode=mode)
    assert ctx.error is None
    assert ctx.state == TaskState.HUMAN_REVIEW
    assert ctx.refined_goal == "Write add(a, b)"
    assert ctx.expert_panel == ["MathematicianAgent", "StatisticianAgent"]
    assert "def add" in ctx.code_output
    assert ctx.test_results["executed"] is False
    assert ctx.council_verdict["verdict"] == "APPROVED"
    assert len(ctx.council_verdict["votes"]) == 7


@pytest.mark.parametrize("mode", ["lab", "research"])
def test_research_modes_skip_coding(ollama_server, orchestrator, mode):
    ctx = orchestrator().execute("Why is the sky blue?", mode=mode)
    assert ctx.error is None
    assert ctx.state == TaskState.HUMAN_REVIEW
    assert ctx.research_findings
    assert ctx.code_output is None


def test_invention_mode(ollama_server, orchestrator, tmp_path):
    ctx = orchestrator().execute("Self-healing roads", mode="invent")
    assert ctx.error is None
    assert ctx.state == TaskState.HUMAN_REVIEW
    assert list((tmp_path / "latex_docs").glob("*.tex"))


def test_partner_can_ask_for_changes(
    ollama_server, orchestrator, monkeypatch
):
    from agents.pipeline.pipeline_agents import Partner

    reviews = iter([True, False])
    monkeypatch.setattr(
        Partner,
        "review",
        lambda *a: {"requires_changes": next(reviews), "feedback": "hm"},
    )
    ctx = orchestrator().execute("Write a function", mode="code")
    assert ctx.error is None
    assert ctx.state == TaskState.HUMAN_REVIEW


def test_override_works_even_if_memory_is_broken(
    ollama_server, orchestrator, monkeypatch
):
    def broken(*args, **kwargs):
        raise OSError("no internet, no embedding model")

    monkeypatch.setattr(KnowledgeGraph, "get_relevant_context", broken)
    monkeypatch.setattr(KnowledgeGraph, "store", broken)
    orch = orchestrator()
    ctx = orch.execute("Write a function", mode="code", task_id="abc")
    assert ctx.task_id == "abc"
    assert orch.accept_override("abc", "me", "looks good") is True
    assert orch.current_context.state == TaskState.DONE


def test_says_so_when_ollama_is_down(orchestrator, monkeypatch):
    monkeypatch.delenv("AETHERION_TEST_MODE")
    monkeypatch.setenv("OLLAMA_HOST", "http://127.0.0.1:9")
    assert LLMWrapper().available is False
    ctx = orchestrator().execute("Write a function")
    assert ctx.state == TaskState.FAILED
    assert "Ollama is not running" in ctx.error


@pytest.mark.parametrize("reply", ["no json here", "{}", '{"score": null}'])
def test_sloppy_review_does_not_crash(monkeypatch, reply):
    monkeypatch.setattr(
        LLMWrapper,
        "generate",
        lambda *a, **k: {"content": reply, "confidence": 0.5},
    )
    review = Partner().review("x = 1", "set x")
    assert review["requires_changes"] is False
    assert review["feedback"] == ""
    assert Tester().analyze("x = 1")["passed"] is True
    assert Debugger().fix("x = 1", "err", "")["content"] == "x = 1"
