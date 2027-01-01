"""
Does a judge from another model family catch what the other six miss?

All seven judges normally use the same model, so they may share its blind
spots. This takes 100 questions with known answers, lets the judge panel vote on
the model's answers, then gives one seat to another model family.

First check every model alone on questions you don't mind tuning on:

    python -m evaluation.odd_judge pick ARC-Challenge-Test.jsonl --folder tryout \\
        --model llama3.1:8b
    python -m evaluation.odd_judge solo --folder tryout --model llama3.1:8b

Then the real test, with questions nobody has seen:

    python -m evaluation.odd_judge pick ARC-Challenge-Test.jsonl --folder final \\
        --model llama3.1:8b --skip 400
    python -m evaluation.odd_judge vote --folder final --run same --model llama3.1:8b
    python -m evaluation.odd_judge vote --folder final --run odd --model llama3.1:8b \\
        --odd-model qwen3.5:9b
    python -m evaluation.odd_judge compare --folder final

The questions are from ARC (https://allenai.org/data/arc). `pick` goes through
them in random order until the model got 50 right and 50 wrong, so these are
mistakes it really makes. You can stop and start again any time. My results are
in odd_judge_results/README.md.
"""

import argparse
import json
import random
import re
from concurrent.futures import ThreadPoolExecutor
from math import comb, sqrt
from pathlib import Path

from agents.council.council import JudgePanel
from core.protocol import LLMWrapper

FOLDER = Path(__file__).parent / "odd_judge_results"
SEAT = "Evaluator"  # its job includes "is it correct?"
SEED = 2027
NEEDED_GAP = 0.3  # for a seat: objects to wrong answers 30 points more often
OBJECTIONS = ("reject", "revision")
VERDICTS = ("approve", "revision", "reject", "abstain")


# Ollama only lets them write this, so no vote gets lost in a long essay. The
# reasoning comes first, so it can change the vote.
VOTE = {
    "type": "object",
    "properties": {
        "reasoning": {"type": "string", "maxLength": 500},
        "verdict": {"type": "string", "enum": list(VERDICTS)},
        "confidence": {"type": "number", "minimum": 0, "maximum": 1},
        "score": {"type": "number", "minimum": 0, "maximum": 10},
    },
    "required": ["reasoning", "verdict", "confidence", "score"],
}


class JudgeLLM(LLMWrapper):
    """Short answers, and it stops instead of quietly making one up."""

    def generate(self, prompt, model=None, **_):
        if not self.available or self.client is None:
            raise RuntimeError("Ollama isn't running, or test mode is on")
        name = model or self.model
        # gpt-oss can't stop thinking, only do less of it
        slow = name.startswith("gpt-oss")
        reply = self.client.chat(
            model=name,
            messages=[{"role": "user", "content": prompt}],
            format=VOTE if '"verdict"' in prompt else None,
            think="low" if slow else False,
            options={
                "temperature": self.temperature,
                "num_predict": 1000 if slow else 300,
            },
        )
        text = reply["message"]["content"]
        if not text.strip():
            raise RuntimeError(f"{name} gave an empty answer")
        return {"content": text}


def read(name):
    path = FOLDER / name
    if not path.exists():
        return []
    lines = path.read_text(encoding="utf-8").splitlines()
    return [json.loads(line) for line in lines]


def save(name, rows, mode="w"):
    with (FOLDER / name).open(mode, encoding="utf-8") as file:
        for row in rows:
            file.write(json.dumps(row, ensure_ascii=False) + "\n")
            file.flush()


# --- pick 100 questions ---------------------------------------------------
def load_arc(source):
    """All questions with the options A to D, in random order."""
    questions = []
    for line in Path(source).read_text(encoding="utf-8").splitlines():
        raw = json.loads(line)
        choices = {c["label"]: c["text"] for c in raw["question"]["choices"]}
        if list(choices) == list("ABCD"):
            options = "\n".join(f"{k}) {v}" for k, v in choices.items())
            questions.append(
                {
                    "id": raw["id"],
                    "question": f"{raw['question']['stem']}\n{options}",
                    "correct": raw["answerKey"],
                }
            )
    random.Random(SEED).shuffle(questions)
    return questions


def chosen_letter(text):
    found = re.findall(r"answer\W*(?:is\W*)?([ABCD])\b", text, re.IGNORECASE)
    return found[-1].upper() if found else None


def answer(llm, item):
    text = llm.generate(
        f"{item['question']}\n\nExplain your choice in one or two sentences. "
        'Then end with a line like "Answer: B".'
    )["content"]
    letter = chosen_letter(text)
    return {
        **item,
        "answer": text,
        "letter": letter,
        "right": letter == item["correct"],
    }


def pick(llm, questions, workers, each=50):
    right, wrong, asked = [], [], 0
    with ThreadPoolExecutor(workers) as pool:
        while len(right) < each or len(wrong) < each:
            batch = questions[asked : asked + 20]
            if not batch:
                raise RuntimeError("Ran out of questions")
            asked += len(batch)
            for row in pool.map(lambda q: answer(llm, q), batch):
                if row["letter"]:
                    (right if row["right"] else wrong).append(row)
            print(f"{asked} asked, {len(wrong)} wrong", flush=True)
    save("questions.jsonl", right[:each] + wrong[:each])


# --- collect the votes ----------------------------------------------------
def vote(council, question, judge):
    # only the judge: no clean-up or fact check before it, so nothing else
    # can change between the two runs
    others = {j: {"enabled": False} for j in council.judges if j != judge}
    votes = council._collect_votes(
        question["answer"], question["question"], {}, [], others
    )
    result = council._serialize_votes(votes)[0]
    return {
        "id": question["id"],
        "judge": judge,
        "model": council.judge_models.get(judge, council.llm.model),
        "own_letter": chosen_letter(result["own_answer"]),
        "own_answer": result["own_answer"],
        "reasoning": result["reasoning"],
        "verdict": result["verdict"],
        "score": result["score"],
        "confidence": result["confidence"],
    }


def collect(council, run, questions, workers, judges=None):
    name = f"votes_{run}.jsonl"
    done = {(row["id"], row["judge"]) for row in read(name)}
    # judge by judge, so two models never fight over the same CPU
    todo = [
        (q, judge)
        for judge in judges or sorted(council.judges, key=lambda j: j == SEAT)
        for q in questions
        if (q["id"], judge) not in done
    ]
    with ThreadPoolExecutor(workers) as pool:
        for row in pool.map(lambda item: vote(council, *item), todo):
            save(name, [row], "a")
            done.add((row["id"], row["judge"]))
            print(f"{run}: {len(done)} votes", flush=True)


# --- one model alone ------------------------------------------------------
def solo(questions, votes):
    """Can it tell right from wrong? It needs a clear gap to get a seat."""
    right = {q["id"]: q["right"] for q in questions}
    if set(right) != {v["id"] for v in votes}:
        raise ValueError("Some votes are missing, run `solo` again")
    caught = [v["verdict"] in OBJECTIONS for v in votes if not right[v["id"]]]
    false_alarms = [v["verdict"] in OBJECTIONS for v in votes if right[v["id"]]]
    gap = sum(caught) / len(caught) - sum(false_alarms) / len(false_alarms)
    return {
        "caught": share(sum(caught), len(caught)),
        "false alarms": share(sum(false_alarms), len(false_alarms)),
        "gap": round(gap, 2),
        "gets a seat": gap >= NEEDED_GAP,
    }


# --- compare --------------------------------------------------------------
def share(part, whole):
    """Count, percentage and 95% range (Wilson)."""
    if not whole:
        return "0/0"
    p, z = part / whole, 1.96
    bottom = 1 + z * z / whole
    middle = (p + z * z / (2 * whole)) / bottom
    half = z * sqrt(p * (1 - p) / whole + z * z / (4 * whole**2)) / bottom
    low, high = max(0, middle - half), min(1, middle + half)
    return f"{part}/{whole} = {p:.0%} (95% range {low:.0%} to {high:.0%})"


def mcnemar(only_same, only_odd):
    """Chance of a difference this big if swapping the model did nothing."""
    total = only_same + only_odd
    tail = sum(comb(total, k) for k in range(min(only_same, only_odd) + 1))
    return min(1.0, 2 * tail / 2**total)


def by_question(votes):
    table = {}
    for row in votes:
        table.setdefault(row["id"], {})[row["judge"]] = row["verdict"]
    return table


def compare(questions, same, odd):
    """How often each judge in the swapped seat objects, per situation."""
    same, odd = by_question(same), by_question(odd)
    for run in (same, odd):
        if {q["id"] for q in questions} != set(run) or any(
            len(votes) != 7 for votes in run.values()
        ):
            raise ValueError("Some votes are missing, run `vote` again")

    def approvals(q):  # by the other six, in the first run
        votes = same[q["id"]].items()
        return sum(v == "approve" for judge, v in votes if judge != SEAT)

    def objecting(q):
        votes = same[q["id"]].items()
        return sum(v in OBJECTIONS for judge, v in votes if judge != SEAT)

    situations = {
        "six are wrong: most approve a wrong answer": [
            q for q in questions if not q["right"] and approvals(q) >= 4
        ],
        "six are wrong: all approve a wrong answer": [
            q for q in questions if not q["right"] and approvals(q) == 6
        ],
        "six are wrong: most object to a right answer": [
            q for q in questions if q["right"] and objecting(q) >= 4
        ],
        "six are right: most approve a right answer": [
            q for q in questions if q["right"] and approvals(q) >= 4
        ],
        "every wrong answer": [q for q in questions if not q["right"]],
        "every right answer": [q for q in questions if q["right"]],
    }
    result = {}
    for name, group in situations.items():
        pairs = [
            (
                same[q["id"]][SEAT] in OBJECTIONS,
                odd[q["id"]][SEAT] in OBJECTIONS,
            )
            for q in group
        ]
        result[name] = {
            "questions": len(pairs),
            "same": sum(a for a, _ in pairs),
            "odd": sum(b for _, b in pairs),
            "p": mcnemar(pairs.count((True, False)), pairs.count((False, True))),
        }
    return result


def report(questions, same, odd):
    for name, row in compare(questions, same, odd).items():
        print(name)
        print("  same model objects: ", share(row["same"], row["questions"]))
        print("  other model objects:", share(row["odd"], row["questions"]))
        print(f"  p = {row['p']:.2g}\n")
    print("Votes:", " / ".join(VERDICTS))
    for run, votes in (("same", same), ("odd", odd)):
        for judge in dict.fromkeys(row["judge"] for row in votes):
            got = [r["verdict"] for r in votes if r["judge"] == judge]
            print(f"  {run:5}{judge:15}", *(got.count(v) for v in VERDICTS))


def main():
    global FOLDER
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[1])
    parser.add_argument("step", choices=["pick", "solo", "vote", "compare"])
    parser.add_argument("source", nargs="?", help="the ARC file, for pick")
    parser.add_argument("--model")
    parser.add_argument("--odd-model")
    parser.add_argument("--run", choices=["same", "odd"])
    parser.add_argument("--workers", type=int, default=4)
    parser.add_argument("--folder", type=Path, default=FOLDER)
    parser.add_argument("--skip", type=int, default=0, help="questions to skip")
    args = parser.parse_args()
    FOLDER = args.folder
    FOLDER.mkdir(exist_ok=True)

    questions = read("questions.jsonl")
    if args.step == "compare":
        report(questions, read("votes_same.jsonl"), read("votes_odd.jsonl"))
        return
    if not args.model:
        parser.error("--model is missing")
    if args.step == "pick":
        if not args.source:
            parser.error("pick needs the ARC file")
        if questions:
            parser.error("questions.jsonl already exists")
        llm = JudgeLLM(args.model, temperature=0)
        pick(llm, load_arc(args.source)[args.skip :], args.workers)
        return
    if args.step == "solo":
        run = "solo_" + re.sub(r"\W", "_", args.model)
        council = JudgePanel(JudgeLLM(args.model, temperature=0))
        collect(council, run, questions, args.workers, [SEAT])
        for name, value in solo(questions, read(f"votes_{run}.jsonl")).items():
            print(f"{args.model} {name}: {value}")
        return
    if not args.run or (args.run == "odd") != bool(args.odd_model):
        parser.error("use --run same, or --run odd with --odd-model")
    council = JudgePanel(
        JudgeLLM(args.model, temperature=0),
        {SEAT: args.odd_model} if args.odd_model else None,
    )
    if args.run == "odd" and not read("votes_odd.jsonl"):
        # nothing changed for the other six, so they keep their votes
        same = read("votes_same.jsonl")
        save("votes_odd.jsonl", [v for v in same if v["judge"] != SEAT])
    collect(council, args.run, questions, args.workers)


if __name__ == "__main__":
    main()
