"""Dedicated single-worker workspace service; no simulated model fallback."""
import asyncio
import os
from contextlib import asynccontextmanager

from core.config import load_env

load_env()

from fastapi import FastAPI, HTTPException, Depends
from api.dependencies import get_current_user
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from core.auth import AuthManager
from core.identity import Refused
from api.routers.conversations import get_store, router as conversations
from api.workspace import runtime
from api.routers import identity, reviews


@asynccontextmanager
async def lifespan(app):
    auth = AuthManager()
    if not auth.auth_enabled or not auth.api_keys or len(auth.jwt_secret) < 32:
        raise RuntimeError("Workspace service requires authentication, API keys, and a JWT secret of at least 32 characters.")
    runtime.initialize()
    reviews.initialize()
    yield
    pending = list(runtime.tasks.values()) + list(reviews.running.values())
    for task in pending:
        task.cancel()
    await asyncio.gather(*pending, return_exceptions=True)


app = FastAPI(title="Asch Live Workspace", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=[x.strip() for x in os.getenv("ASCH_CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(",") if x.strip()], allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"], allow_headers=["Authorization", "Content-Type"])
# Mount persistent CRUD and authenticated event routes from the legacy router.
from fastapi import APIRouter
persistent = APIRouter()
persistent.routes = [route for route in conversations.routes if not route.path.endswith(("/messages", "/cancel"))]
app.include_router(persistent, prefix="/api")
app.include_router(runtime.router, prefix="/api")
app.include_router(reviews.router, prefix="/api")
app.include_router(identity.router, prefix="/api")


class Login(BaseModel):
    api_key: str


@app.post("/api/auth/login")
def login(body: Login):
    auth = AuthManager()
    info = auth.verify_api_key(body.api_key)
    if not info:
        raise HTTPException(401, "Invalid API key")
    return {"access_token": auth.generate_jwt(info["sub"], info["role"], auth.jwt_secret), "role": info["role"], "user": {"role": info["role"]}}


@app.get("/health/live")
def health():
    return {
        "status": "alive",
        "demo": False,
        "model_configured": bool(os.getenv("ASCH_CHAT_MODEL")),
        "modes": ["quick", "standard", "research", "council"],
    }


@app.get("/health/ready")
def readiness():
    auth = AuthManager()
    checks = {
        "auth": bool(
            auth.auth_enabled
            and auth.api_keys
            and len(auth.jwt_secret) >= 32
        ),
        "model": bool(os.getenv("ASCH_CHAT_MODEL", "").strip()),
        "database": False,
    }
    try:
        with get_store().connect() as db:
            db.execute("SELECT 1").fetchone()
        checks["database"] = True
    except Exception:
        checks["database"] = False
    ready = all(checks.values())
    payload = {
        "status": "ready" if ready else "not_ready",
        "checks": checks,
        "model": os.getenv("ASCH_CHAT_MODEL", "").strip() or None,
    }
    if not ready:
        raise HTTPException(status_code=503, detail=payload)
    return payload


@app.get("/api/auth/providers")
def how_to_sign_in():
    return {"auth_required": True, "server": AuthManager().server_key()}


@app.exception_handler(Refused)
async def login_refused(request, error):
    return JSONResponse({"detail": str(error)}, status_code=error.status)


@app.get("/api/institution/catalog")
def catalog(user=Depends(get_current_user)):
    from institution.registry import CATALOG
    return {"colleges": sorted({a.college for a in CATALOG.values()}), "agents": [{"id": a.id, "college": a.college, "expertise": a.expertise, "version": a.version} for a in CATALOG.values()]}
