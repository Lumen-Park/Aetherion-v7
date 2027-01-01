import os
import tempfile

# Keep whoever's personal .env and audit log out of the tests, and pretend
# Ollama is there (same thing CI does).
os.environ["ASCH_SKIP_DOTENV"] = "1"
os.environ["ASCH_TEST_MODE"] = "true"
os.environ["ASCH_AUDIT_LOG_PATH"] = os.path.join(
    tempfile.mkdtemp(prefix="asch_audit_"), "audit.log"
)
for name in ("OLLAMA_MODEL", "OLLAMA_HOST", "ASCH_CHAT_MODEL"):
    os.environ.pop(name, None)
