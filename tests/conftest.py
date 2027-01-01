import os
import tempfile

# Keep whoever's personal .env and audit log out of the tests, and pretend
# Ollama is there (same thing CI does).
os.environ["AETHERION_SKIP_DOTENV"] = "1"
os.environ["AETHERION_TEST_MODE"] = "true"
os.environ["AETHERION_AUDIT_LOG_PATH"] = os.path.join(
    tempfile.mkdtemp(prefix="aetherion_audit_"), "audit.log"
)
for name in ("OLLAMA_MODEL", "OLLAMA_HOST", "AETHERION_CHAT_MODEL"):
    os.environ.pop(name, None)
