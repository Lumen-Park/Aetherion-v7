#!/usr/bin/env python3
"""
Starts everything: the API, the dashboard and (if Redis is running) a worker.

    python run.py            start on http://127.0.0.1:8000
    python run.py --build    rebuild the dashboard first
    python run.py --login    turn login on and get an access key
    python run.py --anywhere reach it from your phone, encrypted (Tailscale)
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


def is_local(host: str) -> bool:
    return host in ("localhost", "::1") or host.startswith("127.")


def login_problem(args, login_is_on: bool) -> str:
    """Without login everyone who can open Asch is an admin, so other devices
    only get in with it. Gives back what to do, or "" if it's fine."""
    if login_is_on or (is_local(args.host) and not args.anywhere):
        return ""
    if args.without_login and not args.anywhere:
        return ""
    return (
        "❌ Other devices could open Asch, but login is off. Everyone who finds"
        " it would be an admin.\n"
        "   Turn it on and get a key:  python run.py --login\n"
        "   Then start it again like you just did."
    )


def main():
    parser = argparse.ArgumentParser(description="Start Asch")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--build", action="store_true", help="rebuild the UI")
    parser.add_argument(
        "--login", action="store_true", help="turn login on, get a key"
    )
    parser.add_argument(
        "--anywhere",
        action="store_true",
        help="private https address for your own devices, needs Tailscale",
    )
    parser.add_argument(
        "--without-login",
        action="store_true",
        help="let everyone on your network in as an admin",
    )
    args = parser.parse_args()
    if args.anywhere and not is_local(args.host):
        parser.error("--anywhere doesn't need --host, leave it out")

    os.chdir(ROOT)
    try:
        import uvicorn

        from core import tailscale
        from core.auth import AuthManager
        from core.config import load_env
        from core.login_setup import turn_login_on
        from core.protocol import LLMWrapper
    except ImportError as e:
        sys.exit(f"❌ {e}\n   Run: pip install -r requirements.txt")

    load_env()
    if args.login:
        key = turn_login_on()
        print("✅ Login is on. This is your access key:\n")
        print(f"   {key}\n")
        print("   Keep it somewhere safe, like a password manager.")
        print("   It's saved in .env, so never share that file.")
        return
    problem = login_problem(args, AuthManager().auth_enabled)
    if problem:
        sys.exit(problem)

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

    made_address = False
    if args.anywhere:
        try:
            address, made_address = tailscale.open_address(args.port)
        except (tailscale.NotReady, OSError, subprocess.SubprocessError) as e:
            if worker:
                worker.terminate()
            sys.exit(f"❌ {e}")
        os.environ["ASCH_PUBLIC_URL"] = address
        print(f"🔒 On your other devices with Tailscale: {address}")

    print(f"🚀 Open http://{args.host}:{args.port}\n")
    try:
        uvicorn.run("api.main:app", host=args.host, port=args.port)
    finally:
        if made_address:
            tailscale.close_address()
        if worker:
            worker.terminate()
            worker.wait(timeout=30)


if __name__ == "__main__":
    main()
