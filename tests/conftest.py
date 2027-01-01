import os
import tempfile

import pytest

# Keep whoever's personal .env and audit log out of the tests, and pretend
# Ollama is there (same thing CI does).
os.environ["ASCH_SKIP_DOTENV"] = "1"
os.environ["ASCH_TEST_MODE"] = "true"
os.environ["ASCH_AUDIT_LOG_PATH"] = os.path.join(
    tempfile.mkdtemp(prefix="asch_audit_"), "audit.log"
)
os.environ["ASCH_IDENTITY_DB"] = os.path.join(
    tempfile.mkdtemp(prefix="asch_identity_"), "identity.sqlite3"
)
os.environ["ASCH_BLIND_DB"] = os.path.join(
    tempfile.mkdtemp(prefix="asch_blind_"), "blind.sqlite3"
)
for name in (
    "OLLAMA_MODEL",
    "OLLAMA_HOST",
    "OLLAMA_BASE_URL",
    "ASCH_CHAT_MODEL",
):
    os.environ.pop(name, None)


@pytest.fixture(autouse=True)
def no_saved_judge_models(monkeypatch, tmp_path):
    """Your own choice in Settings can't change test results either."""
    from core import judge_models

    monkeypatch.setattr(judge_models, "FILE", tmp_path / "judge_models.json")
