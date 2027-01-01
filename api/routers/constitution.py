"""
/api/constitution – same handlers as /api/council, this is the address the
dashboard's constitution editor uses.
"""

from fastapi import APIRouter, Depends

from api.dependencies import get_current_user
from api.routers import council
from core.workspace import DEFAULT_CONSTITUTION

router = APIRouter(prefix="/constitution", tags=["Constitution"])


@router.get("/defaults")
def default_constitution(user: dict = Depends(get_current_user)):
    """What you get back when you press "reset to default"."""
    return {"constitution": DEFAULT_CONSTITUTION}


router.add_api_route(
    "/preview", council.preview_constitution, methods=["POST"]
)
router.add_api_route(
    "/{workspace_id}", council.get_constitution, methods=["GET"]
)
router.add_api_route(
    "/{workspace_id}", council.update_constitution, methods=["PUT"]
)
router.add_api_route(
    "/{workspace_id}/audit", council.get_audit_log, methods=["GET"]
)
