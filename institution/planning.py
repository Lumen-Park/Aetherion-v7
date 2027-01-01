"""Inspectable task decomposition; plans are advisory, never execution authority."""

from institution.registry import select


def create_plan(goal, mode="standard"):
    agents = [agent.id for agent in select(goal)] if mode == "standard" else []
    steps = [
        {
            "id": "frame",
            "title": "Clarify the outcome and constraints",
            "depends_on": [],
            "agent": "Chief of Staff",
        }
    ]
    previous = "frame"
    for index, agent in enumerate(agents):
        identifier = f"specialist-{index + 1}"
        steps.append(
            {
                "id": identifier,
                "title": "Produce a bounded advisory summary",
                "depends_on": [previous],
                "agent": agent,
            }
        )
        previous = identifier
    steps.extend(
        [
            {
                "id": "review",
                "title": "Check evidence, limitations and dissent",
                "depends_on": [previous],
                "agent": "Judge panel" if mode == "council" else "Chief of Staff",
            },
            {
                "id": "synthesize",
                "title": "Present the result and the next reversible action",
                "depends_on": ["review"],
                "agent": "Chief of Staff",
            },
        ]
    )
    return {
        "version": 1,
        "goal": goal[:2000],
        "mode": mode,
        "steps": steps,
        "authority": "advisory",
    }


def reflection(summary, status, verdict=None):
    return {
        "status": status,
        "evidence": summary[:1600],
        "verdict": verdict,
        "principle": "Review the evidence and unresolved limitations before reuse.",
        "promotion": "requires_human_verification",
    }
