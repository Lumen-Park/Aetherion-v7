"""Lazy core exports keep optional integrations optional."""

import importlib
import os


def use_old_settings() -> None:
    """Asch used to be called Aetherion, so AETHERION_* settings still work."""
    for name, value in list(os.environ.items()):
        if name.startswith("AETHERION_"):
            os.environ.setdefault("ASCH_" + name[len("AETHERION_") :], value)


# every entry point imports core before it reads a setting
use_old_settings()

_EXPORTS = {
    "AuthManager": "core.auth",
    "AgentReputation": "core.memory",
    "Archivist": "core.memory",
    "KnowledgeGraph": "core.memory",
    "MemoryEntry": "core.memory",
    "OAuthManager": "core.oauth",
    "OIDCProvider": "core.oauth",
    "AgentMessage": "core.protocol",
    "LLMWrapper": "core.protocol",
    "Priority": "core.protocol",
    "StrictLLMWrapper": "core.protocol",
    "ToolEnabledLLMWrapper": "core.protocol",
    "Verdict": "core.protocol",
    "VALID_TRANSITIONS": "core.task_state",
    "TaskContext": "core.task_state",
    "TaskState": "core.task_state",
    "TaskStateManager": "core.task_state",
    "WorkspaceManager": "core.workspace",
}
__all__ = list(_EXPORTS)


def __getattr__(name):
    if name not in _EXPORTS:
        raise AttributeError(name)
    value = getattr(importlib.import_module(_EXPORTS[name]), name)
    globals()[name] = value
    return value
