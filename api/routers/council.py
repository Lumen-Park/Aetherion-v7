"""
Constitution management endpoints with live preview and audit history.
"""

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, model_validator
from typing import Dict, Any, List, Optional
from core.workspace import InvalidWorkspaceId, WorkspaceManager, DEFAULT_CONSTITUTION
from core.auth import AuthManager
from api.dependencies import get_current_user, require_role
from agents.council.council import JudgePanel
from core import judge_models
from core.protocol import LLMWrapper

router = APIRouter(tags=["Judge panel"])

workspace_manager = WorkspaceManager()


class ConstitutionUpdate(BaseModel):
    judges: Dict[str, Dict[str, Any]]
    thresholds: Dict[str, float]

    @model_validator(mode="after")
    def check_it_can_work(self):
        # a broken constitution would only show up later, in a failed task
        if not any(j.get("enabled", True) for j in self.judges.values()):
            raise ValueError("Keep at least one judge switched on")
        approved = self.thresholds.get("approved")
        revision = self.thresholds.get("revision")
        if approved is None or revision is None or revision > approved:
            raise ValueError(
                "The approval score has to be above the revision score"
            )
        return self


class PreviewRequest(BaseModel):
    output: str
    goal: str
    constitution: Optional[Dict[str, Any]] = None


class JudgeModels(BaseModel):
    judges: Dict[str, str]


class AuditEntry(BaseModel):
    timestamp: float
    operator: str
    previous: Dict[str, Any]
    new: Dict[str, Any]


# These must stay above /{workspace_id}, or it swallows them
@router.get("/stats")
def council_stats(user: dict = Depends(get_current_user)):
    """Totals over the latest judge panel verdicts."""
    from api.tasks.redis_state import verdict_stats

    return verdict_stats()


@router.get("/judges")
def council_judges(user: dict = Depends(get_current_user)):
    return {"judges": list(DEFAULT_CONSTITUTION["judges"])}


@router.get("/models")
def get_judge_models(user: dict = Depends(get_current_user)):
    """Which model each judge uses, and what else you could pick."""
    chosen = judge_models.chosen()
    return {
        "default": judge_models.default_model(),
        "chat_default": judge_models.chat_model(),
        "judges": {name: chosen.get(name, "") for name in judge_models.JUDGES},
        "installed": judge_models.installed(),
        "passed": judge_models.PASSED,
        "can_edit": AuthManager().authorize(user, "admin"),
    }


@router.put("/models")
def save_judge_models(
    update: JudgeModels, user: dict = Depends(require_role("admin"))
):
    """An empty name means the judge uses the normal model again."""
    unknown = set(update.judges) - set(judge_models.JUDGES)
    if unknown:
        raise HTTPException(422, f"There is no judge {min(unknown)}")
    models = {judge: name for judge, name in update.judges.items() if name}
    here = judge_models.installed()
    if models and here is None:
        raise HTTPException(503, "Ollama isn't running, so I can't check it.")
    gone = set(models.values()) - set(here or [])
    if gone:
        raise HTTPException(409, f"{min(gone)} isn't installed in Ollama.")
    judge_models.save(models, user.get("sub", "unknown"))
    return get_judge_models(user)


@router.get("/{workspace_id}")
async def get_constitution(
    workspace_id: str,
    user: dict = Depends(require_role("admin")),
):
    """Retrieve the current constitution for a workspace."""
    try:
        constitution = workspace_manager.get_constitution(workspace_id)
        return {"workspace_id": workspace_id, "constitution": constitution}
    except InvalidWorkspaceId:
        raise
    except Exception as e:
        raise HTTPException(status_code=404, detail=str(e))


@router.put("/{workspace_id}")
async def update_constitution(
    workspace_id: str,
    update: ConstitutionUpdate,
    user: dict = Depends(require_role("admin")),
):
    """Update the constitution for a workspace."""
    constitution = {
        "judges": update.judges,
        "thresholds": update.thresholds,
    }
    operator = user.get("sub", user.get("email", "unknown"))
    workspace_manager.create_workspace(workspace_id)  # no-op if it exists
    success = workspace_manager.update_constitution(workspace_id, constitution, operator=operator)
    if not success:
        raise HTTPException(status_code=404, detail="Workspace not found")
    return {"status": "updated", "workspace_id": workspace_id}


@router.get("/{workspace_id}/audit")
async def get_audit_log(
    workspace_id: str,
    limit: int = 50,
    user: dict = Depends(require_role("admin")),
):
    """Retrieve the audit history of constitution changes."""
    entries = workspace_manager.get_constitution_audit_log(workspace_id, limit)
    return {"workspace_id": workspace_id, "audit": entries}


@router.post("/preview")
def preview_constitution(
    request: PreviewRequest,
    user: dict = Depends(require_role("admin")),
):
    """
    Test a constitution against sample output and goal.
    Returns the judge panel's verdict using the provided (or default) constitution.
    """
    constitution = request.constitution or DEFAULT_CONSTITUTION
    try:
        models = judge_models.ready(constitution["judges"])
    except judge_models.ModelMissing as error:
        raise HTTPException(status_code=409, detail=str(error))
    llm = LLMWrapper()
    if not llm.available:
        raise HTTPException(
            status_code=503, detail=f"Ollama is not running at {llm.host}"
        )
    council = JudgePanel(llm, models)

    # Build weights from constitution
    weights = {
        name: config.get("weight", 1.0)
        for name, config in constitution["judges"].items()
        if config.get("enabled", True)
    }

    verdict = council.deliberate(
        request.output,
        request.goal,
        weights=weights,
        constitution=constitution,
    )

    return {
        "verdict": verdict["verdict"],
        "score": verdict["score"],
        "votes": verdict["votes"],
        "thresholds_used": constitution["thresholds"],
        "judges_enabled": [
            name for name, cfg in constitution["judges"].items()
            if cfg.get("enabled", True)
        ],
    }
