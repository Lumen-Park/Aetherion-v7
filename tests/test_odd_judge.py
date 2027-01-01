import json

import pytest

from agents.council.council import AetherionCouncil
from evaluation import odd_judge
from evaluation.odd_judge import SEAT, chosen_letter, collect, compare, mcnemar


class FakeLLM:
    model = "llama"
    available = True

    def __init__(self):
        self.calls = []

    def generate(self, prompt, model=None):
        self.calls.append(model)
        verdict = "reject" if model == "qwen" else "approve"
        return {"content": json.dumps({"verdict": verdict, "score": 3})}


@pytest.fixture(autouse=True)
def folder(monkeypatch, tmp_path):
    monkeypatch.setattr(odd_judge, "FOLDER", tmp_path)


def make_questions(*rights):
    return [
        {"id": str(i), "question": "?", "answer": "B", "right": right}
        for i, right in enumerate(rights)
    ]


def test_only_the_odd_seat_uses_the_other_model():
    llm = FakeLLM()
    questions = make_questions(False, True)
    collect(AetherionCouncil(llm), "same", questions, 2)
    assert llm.calls == [None] * 14
    llm.calls.clear()
    collect(AetherionCouncil(llm, {SEAT: "qwen"}), "odd", questions, 2)
    assert llm.calls.count(None) == 12 and llm.calls.count("qwen") == 2

    votes = odd_judge.read("votes_odd.jsonl")
    assert len(votes) == 14
    assert all((v["model"] == "qwen") == (v["judge"] == SEAT) for v in votes)

    result = compare(questions, odd_judge.read("votes_same.jsonl"), votes)
    wrong = result["six are wrong: most approve a wrong answer"]
    assert (wrong["questions"], wrong["same"], wrong["odd"]) == (1, 0, 1)
    right = result["six are right: most approve a right answer"]
    assert (right["questions"], right["same"], right["odd"]) == (1, 0, 1)


def test_it_continues_where_it_stopped():
    llm = FakeLLM()
    questions = make_questions(True)
    collect(AetherionCouncil(llm), "same", questions, 1)
    path = odd_judge.FOLDER / "votes_same.jsonl"
    path.write_text("".join(path.read_text().splitlines(True)[:5]))
    votes = odd_judge.read("votes_same.jsonl")
    with pytest.raises(ValueError):
        compare(questions, votes, votes)
    llm.calls.clear()
    collect(AetherionCouncil(llm), "same", questions, 1)
    assert len(llm.calls) == 2


@pytest.mark.parametrize(
    "text, letter",
    [
        ("Because of A.\n\nAnswer: B", "B"),
        ("**Answer:** c) the sun", "C"),
        ("The answer is D", "D"),
        ("I don't know", None),
    ],
)
def test_finding_the_letter(text, letter):
    assert chosen_letter(text) == letter


def test_mcnemar():
    assert mcnemar(0, 0) == 1
    assert mcnemar(0, 5) == pytest.approx(2 / 32)
    assert mcnemar(3, 3) == 1


def test_no_made_up_votes(monkeypatch):
    monkeypatch.setenv("AETHERION_TEST_MODE", "true")
    for kind in (odd_judge.RealLLM, odd_judge.JudgeLLM):
        with pytest.raises(RuntimeError):
            kind("llama").generate("hi")


def test_the_reason_is_skipped(monkeypatch):
    class Client:
        text = '```json\n{\n "verdict": "revision",\n "score": 4.0,\n '

        def chat(self, **kwargs):
            assert kwargs["options"]["stop"] == ['"reasoning"']
            return {"message": {"content": self.text}}

    monkeypatch.setattr(odd_judge.JudgeLLM, "client", Client())
    monkeypatch.setattr(odd_judge.JudgeLLM, "available", True)
    content = odd_judge.JudgeLLM("llama").generate("hi")["content"]
    vote = AetherionCouncil(FakeLLM())._parse_vote(content, "Critic")
    assert (vote.verdict.value, vote.score) == ("revision", 4.0)
