"""
Which model each judge uses. Everyone on this server shares the setting, for
tasks, chats and the network. Judges without a choice use OLLAMA_MODEL.
"""

import json
import os
import time
from pathlib import Path
from typing import Dict, List, Optional

import httpx

JUDGES = (
    "Critic",
    "Security",
    "Alignment",
    "Constraint",
    "Evaluator",
    "Documentation",
    "AschPrime",
)

# Models that passed `evaluation/odd_judge.py solo`, the best one first, and
# what to know about them. Add one here only after it passed, it doesn't
# matter how big or new it is.
PASSED = {
    "qwen3.5:9b": "",
    "llama3.1:8b": (
        "Very strict. In our test it also objected to 24 of 50 right answers."
    ),
}

# next to the workspaces, because the worker can read that folder too.
# A workspace can't have a dot in its name, so they can't mix up.
FILE = Path("workspaces") / "judge_models.json"


class ModelMissing(RuntimeError):
    """A judge should use a model that isn't on this computer."""


def short(model: str) -> str:
    """Ollama says llama3:latest when you only asked for llama3."""
    return model.removesuffix(":latest")


def default_model() -> str:
    return short(os.getenv("OLLAMA_MODEL", "llama3"))


def chat_model() -> str:
    """The chat can have its own normal model."""
    return short(os.getenv("ASCH_CHAT_MODEL") or default_model())


def ollama_url() -> str:
    url = (
        os.getenv("OLLAMA_BASE_URL")
        or os.getenv("OLLAMA_HOST")
        or "http://127.0.0.1:11434"
    ).rstrip("/")
    return url if "://" in url else f"http://{url}"


def installed() -> Optional[List[str]]:
    """The models you can choose, or None if Ollama doesn't answer."""
    try:
        answer = httpx.get(f"{ollama_url()}/api/tags", timeout=3)
        answer.raise_for_status()
        models = answer.json()["models"]
    except (httpx.HTTPError, ValueError, KeyError):
        return None
    return sorted(
        short(model["name"])
        for model in models
        # those only turn text into numbers, they can't answer
        if "bert" not in (model.get("details") or {}).get("family", "")
    )


def chosen() -> Dict[str, str]:
    """Only the judges where somebody picked a model."""
    if not FILE.exists():
        return {}
    return json.loads(FILE.read_text(encoding="utf-8"))["models"]


def save(models: Dict[str, str], operator: str) -> None:
    FILE.parent.mkdir(parents=True, exist_ok=True)
    entry = {
        "timestamp": time.time(),
        "operator": operator,
        "previous": chosen(),
        "new": models,
    }
    with FILE.with_name("judge_models_audit.jsonl").open("a") as log:
        log.write(json.dumps(entry) + "\n")
    # a worker may read it right now, so never show it half a file
    draft = FILE.with_suffix(".tmp")
    draft.write_text(json.dumps({"models": models}), encoding="utf-8")
    draft.replace(FILE)


def missing(models: Dict[str, str]) -> List[str]:
    if os.getenv("ASCH_TEST_MODE") == "true" or not models:
        return []
    here = installed()
    if here is None:  # the judges have their own error for that
        return []
    return sorted(set(models.values()) - set(here))


def ready(rules: Optional[Dict] = None) -> Dict[str, str]:
    """
    The chosen models for a vote. `rules` are the judges of a constitution,
    the ones who are switched off don't need their model.
    """
    models = {
        judge: model
        for judge, model in chosen().items()
        if ((rules or {}).get(judge) or {}).get("enabled", True)
    }
    gone = missing(models)
    if gone:
        raise ModelMissing(
            f"A judge uses {', '.join(gone)}, but Ollama doesn't have it. "
            f"Run `ollama pull {gone[0]}` or pick another model in Settings."
        )
    return models


def reviewer() -> str:
    """The best installed model that may review in a college, or nothing."""
    here = installed() or []
    return next((model for model in PASSED if model in here), "")


def think(model: str):
    """
    Models that think first need minutes for one vote. They passed the test
    without it. gpt-oss can't stop thinking, only do less of it.
    """
    return "low" if model.startswith("gpt-oss") else False
