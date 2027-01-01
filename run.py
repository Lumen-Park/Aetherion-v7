#!/usr/bin/env python3
"""
Starts everything: the API, the dashboard and (if Redis is running) a worker.

    python run.py            start on http://127.0.0.1:8000
    python run.py --build    rebuild the dashboard first
"""

import argparse
import os
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DASHBOARD = ROOT / "dashboard"


def build_dashboard():
    npm = shutil.which("npm")
    if not npm:
        print("⚠️  Node.js isn't installed, so there will be no dashboard.")
        print("   Get it from https://nodejs.org (version 22 or newer).")
        return
    print("📦 Building the dashboard (only the first time takes long)...")
    subprocess.run([npm, "ci"], cwd=DASHBOARD, check=True)
    subprocess.run([npm, "run", "build"], cwd=DASHBOARD, check=True)


def redis_is_running() -> bool:
    import redis

    url = os.getenv("CELERY_BROKER_URL", "redis://localhost:6379/0")
    try:
        return redis.from_url(url, socket_connect_timeout=1).ping()
    except redis.RedisError:
        return False


def start_worker():
    """Celery worker for the "Launch task" page. Threads work on Windows too."""
    command = [sys.executable, "-m", "celery", "-A", "api.celery_app"]
    options = ["--pool=threads", "--concurrency=2", "--loglevel=warning"]
    return subprocess.Popen([*command, "worker", *options], cwd=ROOT)


def main():
    parser = argparse.ArgumentParser(description="Start Asch")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--build", action="store_true", help="rebuild the UI")
    args = parser.parse_args()

    os.chdir(ROOT)
    try:
        import uvicorn

        from core.config import load_env
        from core.protocol import LLMWrapper
    except ImportError as e:
        sys.exit(f"❌ {e}\n   Run: pip install -r requirements.txt")

    load_env()
    if args.build or not (DASHBOARD / "dist" / "index.html").exists():
        build_dashboard()

    # so the dashboard can show your phone where to connect
    os.environ["ASCH_HOST"] = args.host
    os.environ["ASCH_PORT"] = str(args.port)

    llm = LLMWrapper()
    if os.getenv("ASCH_TEST_MODE") == "true":
        print("⚠️  ASCH_TEST_MODE=true in .env, so answers are fake.")
        print("   Set it to false to use your real model.")
    elif llm.available:
        print(f"✅ Ollama is running (model: {llm.model})")
    else:
        print(f"⚠️  Ollama is not running at {llm.host}, no AI answers yet.")
        print(f"   Fix: ollama serve, then: ollama pull {llm.model}")

    worker = None
    if redis_is_running():
        print("✅ Redis is running, starting a task worker")
        worker = start_worker()
    else:
        print("⚠️  Redis is not running, the Launch task page won't work.")

    print(f"🚀 Open http://{args.host}:{args.port}\n")
    try:
        uvicorn.run("api.main:app", host=args.host, port=args.port)
    finally:
        if worker:
            worker.terminate()
            worker.wait(timeout=30)


if __name__ == "__main__":
    main()
