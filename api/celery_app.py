"""
Celery app. Start a worker with: celery -A api.celery_app worker
"""

import os

from celery import Celery

from core.config import load_env

load_env()

celery_app = Celery(
    "aetherion",
    broker=os.getenv("CELERY_BROKER_URL", "redis://localhost:6379/0"),
    backend=os.getenv("CELERY_RESULT_BACKEND", "redis://localhost:6379/1"),
    include=["api.tasks.celery_tasks"],
)

celery_app.conf.update(
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="UTC",
    enable_utc=True,
    task_track_started=True,
    result_expires=7 * 24 * 3600,  # as long as you can still decide on a task
    task_time_limit=600,
    task_soft_time_limit=540,
    worker_prefetch_multiplier=1,
    task_acks_late=True,          # Re‑queue task if worker dies
    task_reject_on_worker_lost=True,  # Ensure task is retried elsewhere
)

# Celery already finishes running tasks on SIGTERM and re-queues lost ones
# (task_acks_late), so there are no custom signal handlers here. We had some,
# and because the API imports this file they froze Ctrl+C for 30 seconds.
