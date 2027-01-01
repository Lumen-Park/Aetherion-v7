"""
Task execution endpoints with progress tracking.
"""

import json
import os
import uuid
import redis
from fastapi import APIRouter, Depends, Header, HTTPException
from kombu.exceptions import OperationalError
from pydantic import BaseModel, Field
from typing import Any, Dict, Literal, Optional

from api.tasks import history
from api.tasks.celery_tasks import run_pipeline_task, run_lab_task
from api.dependencies import get_current_user, require_role
from api.idempotency import get_cached_response, store_response
from core import judge_models
from core.auth import AuthManager
from core.workspace import WORKSPACE_ID, WorkspaceManager

router = APIRouter()
redis_client = redis.from_url(
    os.getenv("CELERY_BROKER_URL", "redis://localhost:6379/0"),
    socket_connect_timeout=2,
)
NO_REDIS = (
    "Tasks need Redis and a Celery worker. Start them with "
    "`docker compose up`, or see the README."
)


class TaskRequest(BaseModel):
    goal: str = Field(min_length=1)
    mode: Literal[
        "pipeline",
        "lab",
        "invent",
        "standard",
        "research",
        "code",
        "invention",
        "mission",
    ] = "pipeline"
    # whose constitution and agent list to use
    workspace_id: str = Field(
        default="default", pattern=f"^{WORKSPACE_ID.pattern}$"
    )


class TaskResponse(BaseModel):
    task_id: str
    status: str
    council_verdict: Optional[Dict[str, Any]] = None
    result: Optional[str] = None
    cached: bool = False


class ProgressResponse(BaseModel):
    state: str
    elapsed: float
    updated_at: float
    estimated_remaining: float
    progress_percent: int


def enqueue(
    task,
    args: list,
    idempotency_key: Optional[str],
    request: TaskRequest,
    mode: str,
    user: dict,
) -> TaskResponse:
    """Queue a task once. Sending the same key again returns the first one."""
    if not AuthManager().can_use_workspace(user, request.workspace_id):
        raise HTTPException(
            status_code=403,
            detail=f"You can't use the workspace {request.workspace_id}. "
            "Ask an admin for access.",
        )
    rules = WorkspaceManager().get_constitution(request.workspace_id)
    try:
        # say it now, not after the agents did all the work
        judge_models.ready(rules.get("judges"))
    except judge_models.ModelMissing as error:
        raise HTTPException(status_code=409, detail=str(error))
    try:
        redis_client.ping()
        cached = idempotency_key and get_cached_response(idempotency_key)
        if cached:
            return TaskResponse(**{**cached, "cached": True})
        task_id = str(uuid.uuid4())
        # save it first, a fast worker could finish before we get to it
        history.add(
            task_id,
            request.goal,
            mode,
            request.workspace_id,
            history.owner_of(user),
        )
        try:
            task.apply_async(args, task_id=task_id)
        except OperationalError:
            history.remove(task_id)
            raise
        queued = {"task_id": task_id, "status": "queued"}
        if idempotency_key:
            store_response(idempotency_key, queued)
    except (redis.RedisError, OperationalError):
        raise HTTPException(status_code=503, detail=NO_REDIS)
    return TaskResponse(**queued)


def check_access(task_id: str, user: dict):
    """Other people's tasks look like they don't exist."""
    try:
        entry = history.get(task_id)
    except redis.RedisError:
        raise HTTPException(status_code=503, detail=NO_REDIS)
    if entry and not history.can_see(entry, user):
        raise HTTPException(status_code=404, detail="Task not found")


def read_status(task, task_id: str) -> TaskResponse:
    """Translate Celery's view of a task into what the dashboard expects."""
    try:
        job = task.AsyncResult(task_id)
        state, result = job.state, job.result
    except (redis.RedisError, OperationalError):
        raise HTTPException(status_code=503, detail=NO_REDIS)

    if state == "SUCCESS":
        # the job ran fine, but the pipeline inside can still have failed
        failed = result.get("state") == "FAILED"
        return TaskResponse(
            task_id=task_id,
            status="failed" if failed else "completed",
            council_verdict=result.get("council_verdict"),
            result=result.get("error") if failed else result.get("result"),
        )
    if state == "FAILURE":
        return TaskResponse(
            task_id=task_id,
            status="failed",
            result=str(result) if result else "Unknown error",
        )
    names = {"PENDING": "pending", "STARTED": "running", "RETRY": "retrying"}
    return TaskResponse(task_id=task_id, status=names.get(state, state))


@router.get("")
def list_tasks(user: dict = Depends(get_current_user)):
    """Your latest tasks, newest first (admins get everybody's)."""
    try:
        return {"tasks": history.visible_to(user)[:100]}
    except redis.RedisError:
        raise HTTPException(status_code=503, detail=NO_REDIS)


@router.get("/{task_id}")
def task_details(task_id: str, user: dict = Depends(get_current_user)):
    """One task with its judge panel session and the finished work."""
    check_access(task_id, user)
    try:
        entry = history.get(task_id)
        session = history.get_session(task_id)
    except redis.RedisError:
        raise HTTPException(status_code=503, detail=NO_REDIS)
    if not entry:
        raise HTTPException(status_code=404, detail="Task not found")
    job = read_status(run_pipeline_task, task_id)
    if job.status == "failed" and entry["status"] in ("queued", "running"):
        entry["status"] = "failed"  # the worker was killed mid-way
    return {
        **history.public(entry),
        "council": history.public(session) if session else None,
        "result": job.result,
    }


@router.post("/pipeline", response_model=TaskResponse)
def run_pipeline(
    request: TaskRequest,
    idempotency_key: Optional[str] = Header(default=None),
    user: dict = Depends(require_role("operator")),
):
    """Queue a pipeline task and return its ID."""
    args = [
        request.goal,
        request.mode,
        user.get("auth_token"),
        request.workspace_id,
    ]
    return enqueue(
        run_pipeline_task, args, idempotency_key, request, request.mode, user
    )


@router.get("/pipeline/{task_id}", response_model=TaskResponse)
def get_pipeline_status(
    task_id: str,
    user: dict = Depends(get_current_user),
):
    """Status and result of a pipeline task."""
    check_access(task_id, user)
    return read_status(run_pipeline_task, task_id)


@router.get("/pipeline/{task_id}/progress", response_model=ProgressResponse)
def get_task_progress(
    task_id: str,
    user: dict = Depends(get_current_user),
):
    """Return fine‑grained progress of a pipeline task."""
    check_access(task_id, user)
    progress_key = f"task_progress:{task_id}"
    try:
        data = redis_client.get(progress_key)
    except redis.RedisError:
        raise HTTPException(status_code=503, detail=NO_REDIS)
    if not data:
        raise HTTPException(status_code=404, detail="Progress not available")
    progress = json.loads(data)

    # Estimated total time based on historical averages (can be tuned)
    state_durations = {
        "QUEUED": 0,
        "REFINING": 10,
        "CURATING": 15,
        "RESEARCHING": 60,
        "DEVELOPING": 90,
        "REVIEWING": 20,
        "TESTING": 30,
        "SANITIZING": 5,
        "FORENSICS": 10,
        "EDGE_CASES": 10,
        "EVALUATING": 20,
        "COUNCIL": 45,
        "HUMAN_REVIEW": 0,
        "APPROVED": 0,
        "REJECTED": 0,
        "REVISION": 0,
        "FAILED": 0,
        "DONE": 0,
    }

    total_estimate = sum(state_durations.values())
    elapsed = progress.get("elapsed", 0)
    current_state = progress["state"]
    state_names = list(state_durations.keys())
    if current_state in state_names:
        current_state_idx = state_names.index(current_state)
    else:
        current_state_idx = 0

    if current_state in ("HUMAN_REVIEW", "APPROVED", "REJECTED", "DONE"):
        current_state_idx = len(state_names)  # all the work is done
    completed_estimate = sum(list(state_durations.values())[:current_state_idx])
    remaining = max(0, total_estimate - elapsed)
    percent = min(100, int((completed_estimate / total_estimate) * 100)) if total_estimate > 0 else 0

    return ProgressResponse(
        state=current_state,
        elapsed=elapsed,
        updated_at=progress["updated_at"],
        estimated_remaining=remaining,
        progress_percent=percent,
    )


@router.post("/lab", response_model=TaskResponse)
def run_lab(
    request: TaskRequest,
    idempotency_key: Optional[str] = Header(default=None),
    user: dict = Depends(require_role("operator")),
):
    """Queue an experiment (lab) task."""
    args = [request.goal, user.get("auth_token"), request.workspace_id]
    return enqueue(run_lab_task, args, idempotency_key, request, "lab", user)


@router.get("/lab/{task_id}", response_model=TaskResponse)
def get_lab_status(
    task_id: str,
    user: dict = Depends(get_current_user),
):
    """Status and result of a lab task."""
    check_access(task_id, user)
    return read_status(run_lab_task, task_id)


@router.post("/override/{task_id}")
def override_task(
    task_id: str,
    reason: str,
    decision: Literal["approve", "reject"] = "approve",
    user: dict = Depends(require_role("admin")),
):
    """Accept or reject a task that waits for a human (admin only)."""
    from agents.governance.meta_orchestrator import MetaOrchestrator
    from api.tasks.redis_state import RedisStateManager
    
    orchestrator = MetaOrchestrator()
    # Load task context from Redis
    try:
        ctx = RedisStateManager.load(task_id)
    except redis.RedisError:
        raise HTTPException(status_code=503, detail=NO_REDIS)
    if not ctx:
        raise HTTPException(status_code=404, detail=f"Task {task_id} not found")
    
    # Restore context to orchestrator
    orchestrator.current_context = ctx
    orchestrator.state_manager.current_context = ctx
    
    success = orchestrator.accept_override(task_id, user.get("sub", "admin"), reason, auth_token=user.get("auth_token"), approve=decision == "approve")
    if not success:
        raise HTTPException(
            status_code=400,
            detail="Override failed. The task has to be in human review.",
        )
    RedisStateManager.delete(task_id)
    history.update(
        task_id, "APPROVED" if decision == "approve" else "REJECTED"
    )
    return {"status": "success", "task_id": task_id}
