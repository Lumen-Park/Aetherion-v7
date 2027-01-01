import json

import pytest

from agents.council.council import JudgePanel
from evaluation import odd_judge
from evaluation.odd_judge import SEAT, chosen_letter, collect, compare, mcnemar


class FakeLLM:
    model = "llama"
    available = True

    def __init__(self):
        self.calls = []

    def generate(self, prompt, model=None, **_):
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
    collect(JudgePanel(llm), "same", questions, 2)
    assert llm.calls == [None] * 28  # solve, then vote
    llm.calls.clear()
    collect(JudgePanel(llm, {SEAT: "qwen"}), "odd", questions, 2)
    assert llm.calls.count(None) == 24 and llm.calls.count("qwen") == 4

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
    collect(JudgePanel(llm), "same", questions, 1)
    path = odd_judge.FOLDER / "votes_same.jsonl"
    path.write_text("".join(path.read_text().splitlines(True)[:5]))
    votes = odd_judge.read("votes_same.jsonl")
    with pytest.raises(ValueError):
        compare(questions, votes, votes)
    llm.calls.clear()
    collect(JudgePanel(llm), "same", questions, 1)
    assert len(llm.calls) == 4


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
    monkeypatch.setenv("ASCH_TEST_MODE", "true")
    with pytest.raises(RuntimeError):
        odd_judge.JudgeLLM("llama").generate("hi")


def test_the_reasoning_comes_before_the_vote(monkeypatch):
    class Client:
        def chat(self, **kwargs):
            assert kwargs["model"] == "qwen"
            if '"verdict"' not in kwargs["messages"][0]["content"]:
                assert kwargs["format"] is None
                return {"message": {"content": "Answer: B"}}
            assert kwargs["format"]["required"][0] == "reasoning"
            vote = {"reasoning": "No", "verdict": "revision", "score": 4}
            return {"message": {"content": json.dumps(vote)}}

    monkeypatch.setattr(odd_judge.JudgeLLM, "client", Client())
    monkeypatch.setattr(odd_judge.JudgeLLM, "available", True)
    council = JudgePanel(odd_judge.JudgeLLM("qwen"))
    row = odd_judge.vote(council, make_questions(False)[0], SEAT)
    assert (row["verdict"], row["own_letter"]) == ("revision", "B")


def test_a_judge_solves_it_before_seeing_the_output():
    class Solver(FakeLLM):
        def generate(self, prompt, model=None):
            self.calls.append(prompt)
            return {"content": "Answer: 42"}

    llm = Solver()
    votes = JudgePanel(llm)._collect_votes("It is 41", "6 times 7?", {}, [])
    solve, judge = llm.calls[:2]
    assert "6 times 7?" in solve and "It is 41" not in solve
    assert "It is 41" in judge and "Answer: 42" in judge
    assert votes[0].own_answer == "Answer: 42"


def test_a_judge_needs_to_know_right_from_wrong():
    questions = make_questions(False, False, True, True)

    def solo(*verdicts):
        votes = [{"id": str(i), "verdict": v} for i, v in enumerate(verdicts)]
        return odd_judge.solo(questions, votes)["gets a seat"]

    assert solo("reject", "revision", "approve", "approve")
    assert not solo("approve", "approve", "approve", "approve")  # always yes
    assert not solo("reject", "reject", "reject", "reject")  # always no
