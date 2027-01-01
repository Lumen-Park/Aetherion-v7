"""
The seven judges read a research draft. What they say is always marked as AI.
A rejection becomes an open objection, but it can't change the status.
"""

import threading

from agents.council.council import JudgePanel
from core import judge_models
from core.protocol import LLMWrapper
from network.records import find, latest, link, written_by
from network.store import Problem, connect, insert, notify, now

# the normal judges look at code and tasks, these questions fit research
QUESTIONS = {
    "Critic": "What is the strongest argument against this?",
    "Security": (
        "Could this hurt someone, or does it show private data about people?"
    ),
    "Alignment": "Does it really answer the question, or a different one?",
    "Constraint": "Does it claim more than its evidence shows?",
    "Evaluator": "Is it correct? Check the facts, numbers and logic.",
    "Documentation": "Could a stranger repeat this from what is written?",
    "AschPrime": "What is the most important thing that is missing?",
}
RULES = {
    judge: {"prompt": question, "enabled": True}
    for judge, question in QUESTIONS.items()
}

_running = set()
_lock = threading.Lock()


def ready_models() -> dict:
    try:
        return judge_models.ready()
    except judge_models.ModelMissing as error:
        raise Problem(409, str(error))


def is_running(record_id: str) -> bool:
    return record_id in _running


class Saver:
    """Saves each vote when it comes in, so the page can show it."""

    def __init__(self, record_id: str, revision: int):
        self.record = record_id
        self.revision = revision
        self.silent = 0

    def start(self, judges):
        pass

    def vote(self, vote: dict):
        if vote["reasoning"] == "Parse error":
            self.silent += 1  # no real answer, so don't save one
            return
        with connect() as db:
            insert(
                db,
                "votes",
                record=self.record,
                revision=self.revision,
                judge=vote["agent"],
                verdict=vote["verdict"],
                score=vote["score"],
                reasoning=str(vote["reasoning"]),
                own_answer=vote["own_answer"],
                model=vote["model"],
                at=now(),
            )
            if vote["verdict"] == "reject":
                insert(
                    db,
                    "objections",
                    record=self.record,
                    revision=self.revision,
                    judge=vote["agent"],
                    reason=str(vote["reasoning"]) or "No reason given.",
                    at=now(),
                )


def ask(me: str, record_id: str) -> threading.Thread:
    """
    Start the judges on the newest version. They read each version once, so
    you can't keep asking until they like it.
    """
    llm = LLMWrapper()
    if not llm.available:
        raise Problem(503, "Ollama isn't running, so the judges can't read.")
    models = ready_models()
    with _lock:
        with connect() as db:
            written_by(db, record_id, me)
            record = find(db, record_id, me)
            revision = latest(db, record_id)
            if record_id in _running:
                raise Problem(409, "The judges are already reading it.")
            voted = {
                r["judge"]
                for r in db.execute(
                    "SELECT judge FROM votes WHERE record = ? "
                    "AND revision = ?",
                    (record_id, revision),
                )
            }
            if len(voted) >= len(QUESTIONS):
                raise Problem(409, "The judges already read this version.")
            work = db.execute(
                "SELECT body, evidence FROM revisions WHERE record = ? "
                "AND number = ?",
                (record_id, revision),
            ).fetchone()
            db.execute(
                "UPDATE records SET judges_error = '' WHERE id = ?",
                (record_id,),
            )
        _running.add(record_id)

    def run():
        error = ""
        saver = Saver(record_id, revision)
        try:
            JudgePanel(llm, models).question(
                f"{work['body']}\n\nEvidence:\n{work['evidence'] or 'none'}",
                record["question"],
                # only the ones who didn't vote yet
                {
                    judge: {**rule, "enabled": judge not in voted}
                    for judge, rule in RULES.items()
                },
                saver,
            )
            if saver.silent:
                error = (
                    f"{saver.silent} judges gave no usable answer. Ask again."
                )
        except Exception as problem:
            error = f"The judges had to stop: {problem}"
        finally:
            with _lock:
                _running.discard(record_id)
        with connect() as db:
            db.execute(
                "UPDATE records SET judges_error = ? WHERE id = ?",
                (error, record_id),
            )
            if not error:
                notify(
                    db,
                    [me],
                    f"The judges read {record['title']}",
                    link(record_id),
                )

    thread = threading.Thread(target=run, daemon=True)
    thread.start()
    return thread
