"""
Remembers what was launched, and passes judge panel votes to the dashboard live.
Everything is in Redis because the worker and the API are separate programs.
"""

import json
import os
import time
from datetime import datetime, timedelta, timezone
from typing import List, Optional

import redis

REDIS_URL = os.getenv("CELERY_BROKER_URL", "redis://localhost:6379/0")
redis_client = redis.from_url(REDIS_URL, socket_connect_timeout=2)

TASKS = "task_history"
TASKS_BY_TIME = "task_history_by_time"
MAX_TASKS = 500
SESSION = "council_session:"
LATEST_SESSIONS = "council_sessions"
CHANNEL = "council_events"
SESSION_TTL = 7 * 24 * 3600
# the worker kills a task after 10 minutes, so this one isn't coming back
STALLED_AFTER = 15 * 60

FINISHED = {
    "HUMAN_REVIEW": "review",
    "APPROVED": "approved",
    "DONE": "approved",
    "REJECTED": "rejected",
    "FAILED": "failed",
}


def can_see(entry: dict, user: dict) -> bool:
    """Admins see everything, everyone else only their own tasks."""
    if user.get("role") == "admin":
        return True
    owner = owner_of(user)
    return bool(owner) and entry.get("owner") == owner


def owner_of(user: dict) -> str:
    if user.get("auth_disabled"):
        return "local-admin"
    return str(user.get("sub") or user.get("email") or "")


def public(entry: dict, now: Optional[float] = None) -> dict:
    """What the browser gets: no owner, and dead tasks shown as failed."""
    shown = {key: value for key, value in entry.items() if key != "owner"}
    if shown.get("status") == "running":
        if (now or time.time()) - shown["updated_at"] > STALLED_AFTER:
            shown["status"] = "failed"
    return shown


# ---------------------------------------------------------------------------
# Task history
# ---------------------------------------------------------------------------
def add(task_id: str, goal: str, mode: str, workspace: str, owner: str):
    now = time.time()
    entry = {
        "task_id": task_id,
        "goal": goal[:300],
        "mode": mode,
        "workspace_id": workspace,
        "owner": owner,
        "state": "QUEUED",
        "status": "queued",
        "created_at": now,
        "updated_at": now,
        "verdict": None,
        "score": None,
    }
    redis_client.hset(TASKS, task_id, json.dumps(entry))
    redis_client.zadd(TASKS_BY_TIME, {task_id: now})
    for old in redis_client.zrange(TASKS_BY_TIME, 0, -(MAX_TASKS + 1)):
        remove(old)


def remove(task_id):
    redis_client.hdel(TASKS, task_id)
    redis_client.zrem(TASKS_BY_TIME, task_id)


def get(task_id: str) -> Optional[dict]:
    raw = redis_client.hget(TASKS, task_id)
    return json.loads(raw) if raw else None


def update(task_id: str, state: str, verdict: Optional[dict] = None):
    entry = get(task_id)
    if not entry:
        return
    entry["state"] = state
    entry["status"] = FINISHED.get(state, "running")
    entry["updated_at"] = time.time()
    if verdict:
        entry["verdict"] = verdict.get("verdict")
        entry["score"] = verdict.get("score")
    redis_client.hset(TASKS, task_id, json.dumps(entry))


def visible_to(user: dict) -> List[dict]:
    """Newest first."""
    ids = redis_client.zrevrange(TASKS_BY_TIME, 0, -1)
    if not ids:
        return []
    entries = [json.loads(v) for v in redis_client.hmget(TASKS, ids) if v]
    now = time.time()
    result = []
    for entry in entries:
        if not can_see(entry, user):
            continue
        result.append(public(entry, now))
    return result


def forget_workspace(workspace_id: str):
    """Used when somebody deletes a workspace and everything in it."""
    for raw in redis_client.hvals(TASKS):
        entry = json.loads(raw)
        if entry["workspace_id"] == workspace_id:
            task_id = entry["task_id"]
            remove(task_id)
            redis_client.delete(SESSION + task_id, f"task_state:{task_id}")
            redis_client.zrem(LATEST_SESSIONS, task_id)


def per_day(entries: List[dict], days: int = 14) -> List[dict]:
    """How many tasks were launched on each of the last days (UTC)."""
    today = datetime.now(timezone.utc).date()
    counts = {
        (today - timedelta(days=i)).isoformat(): {"finished": 0, "failed": 0}
        for i in reversed(range(days))
    }
    for entry in entries:
        created = datetime.fromtimestamp(entry["created_at"], timezone.utc)
        day = counts.get(created.date().isoformat())
        if day is None:
            continue
        if entry["status"] == "failed":
            day["failed"] += 1
        elif entry["status"] in FINISHED.values():
            day["finished"] += 1
    return [{"day": day, **count} for day, count in counts.items()]


# ---------------------------------------------------------------------------
# Live judge panel
# ---------------------------------------------------------------------------
class LiveCouncil:
    """The worker calls this while the judges vote."""

    def __init__(self, task_id: str, goal: str, owner: str):
        self.session = {
            "task_id": task_id,
            "goal": goal[:300],
            "owner": owner,
            "judges": [],
            "votes": [],
            "verdict": None,
        }

    def start(self, judges: List[str]):
        self.session.update(
            judges=judges, votes=[], verdict=None, started_at=time.time()
        )
        self._send()

    def vote(self, vote: dict):
        self.session["votes"].append(vote)
        self._send()

    def finish(self, verdict: dict):
        self.session["verdict"] = {
            "verdict": verdict.get("verdict"),
            "score": verdict.get("score"),
            "reason": verdict.get("reason"),
        }
        self._send()

    def _send(self):
        # Always the whole session, so a page that missed a vote (or opened
        # late) is right again with the next message.
        data = json.dumps(self.session)
        task_id = self.session["task_id"]
        try:
            redis_client.setex(SESSION + task_id, SESSION_TTL, data)
            redis_client.zadd(LATEST_SESSIONS, {task_id: time.time()})
            redis_client.zremrangebyrank(LATEST_SESSIONS, 0, -51)
            redis_client.publish(CHANNEL, data)
        except redis.RedisError:
            pass  # a missing live view must not break the vote itself


def get_session(task_id: str) -> Optional[dict]:
    raw = redis_client.get(SESSION + task_id)
    return json.loads(raw) if raw else None


def latest_session(user: dict) -> Optional[dict]:
    """The last judge panel session this user may see."""
    for task_id in redis_client.zrevrange(LATEST_SESSIONS, 0, -1):
        session = get_session(task_id.decode())
        if session and can_see(session, user):
            return session
    return None
