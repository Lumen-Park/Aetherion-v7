"""Asch used to be called Aetherion. Things saved back then must still work."""

import json
import os
import subprocess
import sys

import pytest

from api.routers.conversations import ConversationStore, ProfileUpdate
from core.workspace import WorkspaceManager


@pytest.mark.parametrize(
    "settings, needs_login",
    [
        ({"AETHERION_REQUIRE_AUTH": "true"}, True),
        ({"ASCH_REQUIRE_AUTH": "true"}, True),
        (
            {"AETHERION_REQUIRE_AUTH": "true", "ASCH_REQUIRE_AUTH": "false"},
            False,
        ),
        ({}, False),
    ],
)
def test_old_settings(settings, needs_login):
    """If this breaks, servers that need a login are suddenly open."""
    env = {k: v for k, v in os.environ.items() if "REQUIRE_AUTH" not in k}
    code = (
        "from core.auth import AuthManager; print(AuthManager().auth_enabled)"
    )
    result = subprocess.run(
        [sys.executable, "-c", code],
        env={**env, **settings},
        capture_output=True,
        text=True,
        check=True,
    )
    assert result.stdout.strip() == str(needs_login)


def test_old_rules(tmp_path):
    manager = WorkspaceManager(base_dir=str(tmp_path))
    (tmp_path / "team").mkdir()
    rules = {"judges": {"AetherionPrime": {"enabled": False}}}
    (tmp_path / "team" / "constitution.json").write_text(json.dumps(rules))
    judges = manager.get_constitution("team")["judges"]
    assert judges == {"AschPrime": {"enabled": False}}


def test_old_judge_names(tmp_path):
    store = ConversationStore(str(tmp_path / "chats.sqlite3"))
    names = ["Critic", "B", "C", "D", "E", "F", "Aetherion Prime"]
    store.set_profile(
        "sam", ProfileUpdate(name="Sam", nickname="Sam", council=names)
    )
    assert store.get_profile("sam")["council"] == [*names[:6], "Asch Prime"]
