"""
Keeps task state and judge panel history in Redis.
"""

import json
import redis
import os
from typing import Optional
from core.task_state import TaskContext, TaskState

REDIS_URL = os.getenv("CELERY_BROKER_URL", "redis://localhost:6379/0")
redis_client = redis.from_url(REDIS_URL, socket_connect_timeout=2)
VERDICTS_KEY = "council_verdicts"


def record_verdict(verdict: dict):
    """Remember the last 1000 verdicts for the judge panel page."""
    entry = {"verdict": verdict.get("verdict"), "score": verdict.get("score")}
    redis_client.lpush(VERDICTS_KEY, json.dumps(entry))
    redis_client.ltrim(VERDICTS_KEY, 0, 999)


def verdict_stats() -> dict:
    """Totals for the judge panel page. All zeros if nothing ran (or no Redis)."""
    try:
        history = [
            json.loads(v) for v in redis_client.lrange(VERDICTS_KEY, 0, -1)
        ]
    except redis.RedisError:
        history = []
    total = len(history)
    approved = sum(1 for v in history if v["verdict"] == "APPROVED")
    score = sum(v["score"] or 0 for v in history)
    return {
        "total": total,
        "approval_rate": approved / total if total else 0,
        "avg_score": score / total if total else 0,
    }


class RedisStateManager:
    """Saves and loads TaskContext to/from Redis."""

    PREFIX = "task_state"
    TTL = 7 * 24 * 3600  # a week to decide on a finished task

    @classmethod
    def _key(cls, task_id: str) -> str:
        return f"{cls.PREFIX}:{task_id}"

    @classmethod
    def save(cls, task_id: str, context: TaskContext):
        """Store the entire TaskContext as JSON."""
        data = context.__dict__.copy()
        # Convert enum to string
        data["state"] = data["state"].name
        # Convert non‑serializable fields if any (e.g., expert_panel is list)
        redis_client.setex(
            cls._key(task_id),
            cls.TTL,
            json.dumps(data, default=str)
        )

    @classmethod
    def load(cls, task_id: str) -> Optional[TaskContext]:
        """Load a previously saved TaskContext, or None."""
        raw = redis_client.get(cls._key(task_id))
        if not raw:
            return None
        data = json.loads(raw)
        # Rebuild TaskContext from dict
        data["state"] = TaskState[data["state"]]
        return TaskContext(**data)

    @classmethod
    def delete(cls, task_id: str):
        """Remove the saved state after task completion."""
        redis_client.delete(cls._key(task_id))
