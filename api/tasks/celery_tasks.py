"""
Background tasks. The dashboard queues them, a Celery worker runs them.
"""

import json
import os
import time

import redis

from agents.governance.meta_orchestrator import MetaOrchestrator, TaskState
from api.celery_app import celery_app
from api.tasks.redis_state import RedisStateManager, record_verdict

REDIS_URL = os.getenv("CELERY_BROKER_URL", "redis://localhost:6379/0")
redis_client = redis.from_url(REDIS_URL)


class TrackedOrchestrator(MetaOrchestrator):
    """Saves the task to Redis after every step so the dashboard can see it."""

    def _transition(self, new_state, context_update):
        ctx = super()._transition(new_state, context_update)
        RedisStateManager.save(ctx.task_id, ctx)
        redis_client.setex(
            f"task_progress:{ctx.task_id}",
            3600,
            json.dumps(
                {
                    "state": new_state.name,
                    "elapsed": time.time() - (self.start_time or time.time()),
                    "updated_at": time.time(),
                }
            ),
        )
        return ctx


def _run(task_id: str, goal: str, mode: str, auth_token: str = None) -> dict:
    # If a worker dies Celery hands the task to another one, which starts it
    # again from the beginning. Slower than resuming, but never half-done.
    ctx = TrackedOrchestrator().execute(
        goal, mode=mode, auth_token=auth_token, task_id=task_id
    )
    if ctx.council_verdict:
        record_verdict(ctx.council_verdict)
    # Keep tasks waiting for a human, the override page needs them
    if ctx.state != TaskState.HUMAN_REVIEW:
        RedisStateManager.delete(task_id)
    return {
        "task_id": ctx.task_id,
        "state": ctx.state.name,
        "council_verdict": ctx.council_verdict,
        "result": ctx.code_output or ctx.research_findings,
        "error": ctx.error,
    }


@celery_app.task(bind=True)
def run_pipeline_task(
    self, goal: str, mode: str = "pipeline", auth_token: str = None
):
    return _run(self.request.id, goal, mode, auth_token)


@celery_app.task(bind=True)
def run_lab_task(self, research_question: str, auth_token: str = None):
    return _run(self.request.id, research_question, "lab", auth_token)
