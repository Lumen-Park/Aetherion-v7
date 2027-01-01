"""
Asch API + dashboard. Start it with: python run.py
"""

import asyncio
import os
from contextlib import asynccontextmanager
from pathlib import Path

from core.config import load_env

load_env()  # has to happen before the imports below read their settings

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse

from api.metrics import router as metrics_router
from api.middleware.rate_limit import RateLimiter
from api.origins import DEV_ORIGINS, OriginCheck
from api.routers import (
    agent_catalog,
    agents,
    auth,
    blind,
    compliance,
    constitution,
    conversations,
    council,
    identity,
    institution,
    network,
    overview,
    phone,
    reviews,
    tasks,
    websocket,
)
from api.workspace import runtime
from core.auth import AuthManager
from core.identity import Refused
from core.version import __version__
from core.workspace import InvalidWorkspaceId
from network.store import Problem


@asynccontextmanager
async def lifespan(app):
    manager = AuthManager()
    if manager.auth_enabled and len(manager.jwt_secret) < 32:
        raise RuntimeError(
            "Login is turned on, so ASCH_JWT_SECRET must be a random "
            "string of at least 32 characters. Make one with: "
            'python -c "import secrets; print(secrets.token_urlsafe(48))"'
        )
    runtime.initialize()
    reviews.initialize()
    yield
    pending = [*runtime.tasks.values(), *reviews.running.values()]
    for task in pending:
        task.cancel()
    await asyncio.gather(*pending, return_exceptions=True)


app = FastAPI(
    title="Asch API",
    description="Autonomous AI Research Institution – Web Dashboard",
    version=__version__,
    lifespan=lifespan,
)

# CORS (for React dev server)
app.add_middleware(
    CORSMiddleware,
    allow_origins=DEV_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.add_middleware(RateLimiter)
app.add_middleware(OriginCheck)


@app.exception_handler(InvalidWorkspaceId)
async def bad_workspace_id(request, error):
    return JSONResponse({"detail": str(error)}, status_code=400)


@app.exception_handler(Refused)
async def login_refused(request, error):
    return JSONResponse({"detail": str(error)}, status_code=error.status)


@app.exception_handler(Problem)
async def network_problem(request, error):
    return JSONResponse({"detail": str(error)}, status_code=error.status)


# ---------------------------------------------------------------------------
# Health check endpoints for Kubernetes orchestration
# ---------------------------------------------------------------------------
@app.get("/health/live")
async def liveness():
    """Liveness probe: returns 200 if the process is running."""
    return {"status": "alive"}


@app.get("/health/ready")
def readiness():
    """
    Readiness probe: returns 200 if the service is ready to accept requests.
    Checks that critical dependencies (Ollama, ChromaDB) are available.
    """
    import chromadb
    from chromadb.config import Settings

    from core.protocol import LLMWrapper

    # Check Ollama
    llm = LLMWrapper()
    if not llm.available:
        return JSONResponse(
            status_code=503,
            content={"status": "not ready", "reason": "Ollama unavailable"},
        )

    # Check ChromaDB
    try:
        client = chromadb.Client(Settings(anonymized_telemetry=False))
        client.heartbeat()
    except Exception:
        return JSONResponse(
            status_code=503,
            content={"status": "not ready", "reason": "ChromaDB unavailable"},
        )

    return {"status": "ready"}


# ---------------------------------------------------------------------------
# Routers
# ---------------------------------------------------------------------------
app.include_router(auth.router, prefix="/api/auth", tags=["Authentication"])
app.include_router(identity.router, prefix="/api", tags=["Identity"])
app.include_router(tasks.router, prefix="/api/tasks", tags=["Tasks"])
app.include_router(overview.router, prefix="/api", tags=["Overview"])
app.include_router(phone.router, prefix="/api", tags=["Phone"])
app.include_router(agents.router, prefix="/api/agents", tags=["Agents"])
app.include_router(council.router, prefix="/api/council", tags=["Judge panel"])
app.include_router(websocket.router, prefix="/api/ws", tags=["WebSocket"])
app.include_router(constitution.router, prefix="/api", tags=["Constitution"])
app.include_router(agent_catalog.router, prefix="/api", tags=["Agent Catalog"])
app.include_router(compliance.router, prefix="/api", tags=["Compliance"])
app.include_router(conversations.router, prefix="/api", tags=["Conversations"])
app.include_router(institution.router, prefix="/api", tags=["Institution"])
app.include_router(network.router, prefix="/api", tags=["Network"])
app.include_router(blind.router, prefix="/api", tags=["Blind checks"])
app.include_router(metrics_router, prefix="/api", tags=["Metrics"])

# the real chat + judge panel review endpoints the workspace page talks to
app.include_router(runtime.router, prefix="/api", tags=["Live workspace"])
app.include_router(reviews.router, prefix="/api", tags=["Reviews"])


# ---------------------------------------------------------------------------
# Dashboard
# ---------------------------------------------------------------------------
DASHBOARD = Path(
    os.getenv("ASCH_DASHBOARD_DIR")
    or Path(__file__).resolve().parents[1] / "dashboard" / "dist"
).resolve()

NOT_BUILT = """
<h1>Asch API is running</h1>
<p>The dashboard isn't built yet. Run <code>python run.py --build</code>
or look at the <a href="/docs">API docs</a>.</p>
"""


@app.get("/{path:path}", include_in_schema=False)
def dashboard(path: str):
    """Serve the built React app; unknown pages get index.html (it routes)."""
    if path == "api" or path.startswith("api/"):
        raise HTTPException(status_code=404, detail="Not Found")
    file = (DASHBOARD / path).resolve()
    if file.is_relative_to(DASHBOARD) and file.is_file():
        return FileResponse(file)
    if path.startswith("assets/"):
        raise HTTPException(status_code=404, detail="Not Found")
    index = DASHBOARD / "index.html"
    if index.is_file():
        return FileResponse(index, headers={"Cache-Control": "no-cache"})
    return HTMLResponse(NOT_BUILT)
