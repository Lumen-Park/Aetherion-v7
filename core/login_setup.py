"""Turns login on and makes an access key: python run.py --login"""

import os
import shutil
from pathlib import Path

from dotenv import dotenv_values, set_key

from core.auth import AuthManager

ROOT = Path(__file__).resolve().parent.parent


def turn_login_on(env_file: Path = ROOT / ".env") -> str:
    """Saves the settings in .env and gives back a new admin key. Keys you
    already had keep working."""
    if not env_file.exists():
        example = ROOT / ".env.example"
        if example.exists():
            shutil.copy(example, env_file)
        else:
            env_file.touch()
    os.chmod(env_file, 0o600)  # only you can read it (not on Windows)

    # older files still have the AETHERION_ names
    saved = {
        name.replace("AETHERION_", "ASCH_", 1): value
        for name, value in sorted(dotenv_values(env_file).items())
        if value
    }
    key = AuthManager.generate_api_key()
    keys = [saved.get("ASCH_API_KEYS", ""), f"{key}:admin"]
    secret = saved.get("ASCH_JWT_SECRET", "")
    # you were "local-admin" until now, and stay that with this key
    owners = list(filter(None, saved.get("ASCH_OWNER_KEYS", "").split(",")))
    was_on = saved.get("ASCH_REQUIRE_AUTH", "").lower() == "true"
    if owners or not was_on:
        owners.append(AuthManager._hash_key(key))
    settings = {
        "ASCH_REQUIRE_AUTH": "true",
        "ASCH_JWT_SECRET": (
            secret if len(secret) >= 32 else AuthManager.generate_api_key()
        ),
        "ASCH_API_KEYS": ",".join(filter(None, keys)),
        "ASCH_OWNER_KEYS": ",".join(owners),
    }
    for name, value in settings.items():
        set_key(env_file, name, value, quote_mode="never")
        os.environ[name] = value
    return key
