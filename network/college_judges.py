"""
The AI parts of a college review. The seven judges answer every objection
and then vote. An AI can also take an empty reviewer's place, but only a
model that can tell right from wrong by itself.
"""

import json
import re
import threading

from agents.council.council import JudgePanel
from core.protocol import LLMWrapper, _extract_json_object
from network import colleges
from network.judges import QUESTIONS, RULES
from network.store import Problem, connect, insert, notify, now

# Models that passed `evaluation/odd_judge.py solo`. None did so far. Add one
# here only after it passed, it doesn't matter how big or new it is.
PASSED: tuple = ()

_running = set()
_lock = threading.Lock()


class Stopped(Exception):
    """The review moved on while the AI was still thinking."""


def is_running(review_id: str) -> bool:
    return review_id in _running


def background(review_id: str, work) -> threading.Thread:
    """Run it once per review, and save why if it doesn't work out."""
    with _lock:
        if review_id in _running:
            raise Problem(409, "The AI is already working on it.")
        _running.add(review_id)

    def run():
        error = ""
        try:
            error = work() or ""
        except Stopped:
            pass
        except Exception as problem:
            error = f"The AI had to stop: {problem}"
        finally:
            with _lock:
                _running.discard(review_id)
        with connect() as db:
            colleges.update(db, review_id, judges_error=error)

    thread = threading.Thread(target=run, daemon=True)
    thread.start()
    return thread


def ready_llm() -> LLMWrapper:
    llm = LLMWrapper()
    if not llm.available:
        raise Problem(503, "Ollama isn't running, so the AI can't read it.")
    return llm


# --- judges ----------------------------------------------------------------
def still_judging(db, review_id: str):
    review = colleges.row(db, review_id)
    if review["stage"] != "judges":
        raise Stopped
    return review


def objection_prompt(judge: str, packet: str, objection: str) -> str:
    return f"""
    You are the {judge}, one of seven judges. {QUESTIONS[judge]}

    {packet}

    A reviewer objects:
    {objection}

    Is the reviewer right? Check it against the work, not against how sure it
    sounds. Your first line is only HOLDS if the objection is right, or only
    FAILS if it's wrong. Then say why in one to three sentences.
    """


def read_answer(content: str):
    """(holds, why), or None if the judge didn't really answer."""
    found = re.match(r"\W*(HOLDS|FAILS)\b[\W_]*(.+)", content, re.S | re.I)
    if not found:
        return None
    return found[1].upper() == "HOLDS", found[2].strip()


def answer_objections(llm, review_id: str) -> int:
    """Every judge answers every objection. Returns how many are missing."""
    with connect() as db:
        review = still_judging(db, review_id)
        missing = [
            (judge, place["id"], place["objection"])
            for place in colleges.objections_of(db, review_id)
            for judge in QUESTIONS
            if not db.execute(
                "SELECT 1 FROM college_answers WHERE place = ? AND judge = ?",
                (place["id"], judge),
            ).fetchone()
        ]
    silent = 0
    for judge, place, objection in missing:
        prompt = objection_prompt(judge, review["packet"], objection)
        answer = read_answer(llm.generate(prompt)["content"])
        with connect() as db:
            still_judging(db, review_id)
            if not answer:
                silent += 1
                continue
            insert(
                db,
                "college_answers",
                place=place,
                judge=judge,
                holds=answer[0],
                text=answer[1],
                model=llm.model,
                at=now(),
            )
    return silent


class Saver:
    """Saves each vote when it comes in, so the page can show it."""

    def __init__(self, review, model: str):
        self.review = review
        self.model = model
        self.silent = 0

    def start(self, judges):
        pass

    def vote(self, vote: dict):
        with connect() as db:
            still_judging(db, self.review["id"])
            if vote["reasoning"] == "Parse error":
                self.silent += 1
                return
            insert(
                db,
                "college_votes",
                review=self.review["id"],
                judge=vote["agent"],
                verdict=vote["verdict"],
                score=vote["score"],
                reasoning=str(vote["reasoning"]),
                fingerprint=self.review["fingerprint"],
                model=self.model,
                at=now(),
            )


def vote(llm, review_id: str) -> int:
    with connect() as db:
        review = still_judging(db, review_id)
        voted = {
            r["judge"]
            for r in db.execute(
                "SELECT judge FROM college_votes WHERE review = ?",
                (review_id,),
            )
        }
    saver = Saver(review, llm.model)
    if len(voted) < len(QUESTIONS):
        JudgePanel(llm).question(
            review["packet"],
            review["question"],
            {
                judge: {**rule, "enabled": judge not in voted}
                for judge, rule in RULES.items()
            },
            saver,
        )
    return saver.silent


def start_judges(review_id: str) -> threading.Thread:
    """Start, or go on with the judges who are still missing."""
    llm = ready_llm()

    def work():
        # they answer first, so nobody votes without reading the objections
        silent = answer_objections(llm, review_id)
        if not silent:
            silent = vote(llm, review_id)
        if silent:
            return f"{silent} answers from the judges were no use. Ask again."
        with connect() as db:
            review = still_judging(db, review_id)
            colleges.update(db, review_id, stage="decision")
            colleges.write_down(db, review_id, "The judges voted")
            notify(
                db,
                [review["owner"]],
                f"The judges voted, you decide: {review['title']}",
                colleges.link(review_id),
            )

    return background(review_id, work)


def ask_judges(me: str, review_id: str) -> threading.Thread:
    with connect() as db:
        colleges.owned(db, review_id, me, "judges")
    return start_judges(review_id)


# --- AI reviewers ----------------------------------------------------------
def can_review() -> str:
    """The model that may review, or an empty text."""
    llm = LLMWrapper()
    return llm.model if llm.model in PASSED and llm.available else ""


def review_prompt(college: str, review) -> str:
    return f"""
    You check other people's work for the college of {college}. Look at it
    only from that side. Work it out yourself first, then compare.

    The question: {review['question']}
    The work: {review['body']}

    Return a JSON object:
    - "text": what you checked and what you found, two to five sentences
    - "holds_up": "yes", "changes" or "no"
    - "objection": what is seriously wrong, or an empty text if nothing is
    """


def read_review(content: str) -> dict:
    data = json.loads(_extract_json_object(content))
    answer = {
        name: str(data.get(name) or "").strip()
        for name in ("text", "holds_up", "objection")
    }
    if not answer["text"] or answer["holds_up"] not in (
        "yes",
        "changes",
        "no",
    ):
        raise ValueError("the reviewer gave no usable answer")
    return answer


def fill_places(me: str, review_id: str) -> threading.Thread:
    """
    One AI reviewer per college at most. The same model three times would
    just repeat its own mistakes.
    """
    model = can_review()
    if not model:
        raise Problem(409, "No AI model passed the test for reviewers yet.")
    llm = ready_llm()
    with connect() as db:
        review = colleges.owned(db, review_id, me, "checking")

    def free(db, college):
        places = [
            place
            for place in colleges.places_of(db, review_id)
            if place["college"] == college
        ]
        if any(place["model"] for place in places):
            return None
        return next(filter(colleges.is_empty, places), None)

    def work():
        for college in json.loads(review["colleges"]):
            with connect() as db:
                if not free(db, college):
                    continue
            answer = read_review(
                llm.generate(review_prompt(college, review))["content"]
            )
            with connect() as db:
                if colleges.row(db, review_id)["stage"] != "checking":
                    raise Stopped
                place = free(db, college)  # someone may have taken it
                if place:
                    colleges.save_check(db, place, **answer, model=model)

    return background(review_id, work)
