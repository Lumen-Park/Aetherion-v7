"""
Constitution management endpoints with live preview and audit history.
"""

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, model_validator
from typing import Dict, Any, List, Optional
from core.workspace import InvalidWorkspaceId, WorkspaceManager, DEFAULT_CONSTITUTION
from api.dependencies import get_current_user, require_role
from agents.council.council import JudgePanel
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


class AuditEntry(BaseModel):
    timestamp: float
    operator: str
    previous: Dict[str, Any]
    new: Dict[str, Any]


# These two must stay above /{workspace_id}, or it swallows them
@router.get("/stats")
def council_stats(user: dict = Depends(get_current_user)):
    """Totals over the latest judge panel verdicts."""
    from api.tasks.redis_state import verdict_stats

    return verdict_stats()


@router.get("/judges")
def council_judges(user: dict = Depends(get_current_user)):
    return {"judges": list(DEFAULT_CONSTITUTION["judges"])}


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
    llm = LLMWrapper()
    if not llm.available:
        raise HTTPException(
            status_code=503, detail=f"Ollama is not running at {llm.host}"
        )
    council = JudgePanel(llm=llm)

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
