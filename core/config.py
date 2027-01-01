"""Loads the .env file. Call load_env() first thing in every entry point."""

import os

from dotenv import load_dotenv

from core import use_old_settings


def load_env() -> None:
    """Read .env into os.environ. Real environment variables always win."""
    # tests set this so your personal .env can't change test results
    if os.getenv("ASCH_SKIP_DOTENV") == "1":
        return
    load_dotenv(os.path.join(os.path.dirname(__file__), "..", ".env"))
    use_old_settings()
    # same default model everywhere (the chat won't guess one on its own)
    os.environ.setdefault("OLLAMA_MODEL", "llama3")
