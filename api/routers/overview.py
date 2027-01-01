"""Everything the Overview page shows, in one request."""

import time

import redis
from fastapi import APIRouter, Depends

from agents.colleges.all_colleges import AGENT_REGISTRY
from api.celery_app import celery_app
from api.dependencies import get_current_user
from api.tasks import history
from api.tasks.redis_state import verdict_stats
from core.protocol import LLMWrapper

router = APIRouter()

WORKER_CACHE_SECONDS = 15
_worker = {"checked_at": 0.0, "online": False}


def worker_is_online() -> bool:
    """Asking the workers takes half a second, so remember the answer."""
    if time.time() - _worker["checked_at"] > WORKER_CACHE_SECONDS:
        try:
            _worker["online"] = bool(celery_app.control.ping(timeout=0.5))
        except Exception:
            _worker["online"] = False
        _worker["checked_at"] = time.time()
    return _worker["online"]


@router.get("/overview")
def overview(user: dict = Depends(get_current_user)):
    try:
        tasks = history.visible_to(user)
        redis_online = True
    except redis.RedisError:
        tasks, redis_online = [], False

    llm = LLMWrapper()
    counts = {
        name: sum(1 for task in tasks if task["status"] == name)
        for name in (
            "queued",
            "running",
            "review",
            "approved",
            "rejected",
            "failed",
        )
    }
    return {
        "system": {
            "model": llm.model,
            "ollama": llm.available,
            "redis": redis_online,
            "worker": redis_online and worker_is_online(),
        },
        "agents": len(AGENT_REGISTRY),
        "council": verdict_stats(),
        "counts": counts,
        "total": len(tasks),
        "per_day": history.per_day(tasks),
        "recent": tasks[:6],
        # all of them, so an older one can still send a notification
        "waiting": [t["task_id"] for t in tasks if t["status"] == "review"],
    }
