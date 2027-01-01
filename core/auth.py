"""
Authentication & Authorization Manager
Access keys, and login tokens for people who sign in with their device.
"""

import hashlib
import os
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Optional

from core import identity

try:
    import jwt

    JWT_AVAILABLE = True
except ImportError:
    JWT_AVAILABLE = False


# everyone may use these: the dashboard and the phone app use "personal",
# the API uses "default" when you don't send one
SHARED_WORKSPACES = ("default", "personal")
# who you are while login is off
LOCAL_ADMIN = "local-admin"


class AuthManager:
    """Handles authentication and authorization for Asch operations."""

    def __init__(self):
        self.auth_enabled = (
            os.getenv("ASCH_REQUIRE_AUTH", "false").lower() == "true"
        )
        # run.py sets this if other devices can reach Asch and login is off:
        # this computer goes right in, the others have to knock
        self.knocking = os.getenv("ASCH_KNOCK", "false").lower() == "true"
        self.api_keys = self._load_api_keys()
        self.jwt_secret = os.getenv("ASCH_JWT_SECRET", "")

    def _load_api_keys(self) -> Dict[str, Dict[str, Any]]:
        """Load API keys from environment or config file."""
        keys = {}
        # Format: ASCH_API_KEYS="key1:admin,key2:operator,key3:operator:lab+art"
        # The last part is which workspaces the key can use besides the shared ones
        key_string = os.getenv("ASCH_API_KEYS", "")
        if key_string:
            for item in key_string.split(","):
                if ":" in item:
                    key, role, *more = item.split(":", 2)
                    names = more[0].split("+") if more else []
                    keys[self._hash_key(key.strip())] = {
                        "role": role.strip(),
                        "workspaces": [name.strip() for name in names],
                        "created": datetime.now(timezone.utc).isoformat(),
                    }
        return keys

    def server_key(self) -> str:
        """This server's public key. The phone app remembers it, so another
        computer on the same address can't pretend to be this one."""
        if not self.auth_enabled or len(self.jwt_secret) < 32:
            return ""
        return identity.Identity(self.jwt_secret).server

    @staticmethod
    def _hash_key(key: str) -> str:
        """Hash an API key for secure storage."""
        return hashlib.sha256(key.encode()).hexdigest()

    def verify_api_key(self, api_key: str) -> Optional[Dict[str, Any]]:
        """Verify an API key and return its associated metadata."""
        if not api_key:
            return None
        hashed = self._hash_key(api_key)
        info = self.api_keys.get(hashed)
        if not info:
            return None
        # "run.py --login" saves which keys belong to the person who used Asch
        # before login was on, so they keep their chats and profile
        owners = os.getenv("ASCH_OWNER_KEYS", "").split(",")
        mine = hashed in owners and info["role"] == "admin"
        return self._limited(
            {**info, "sub": LOCAL_ADMIN if mine else "api-key:" + hashed}
        )

    @staticmethod
    def _limited(info: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        """An admin can block someone with an access key too. Not the owner:
        they can make a new key anyway, and it's their way back in."""
        return info if info["sub"] == LOCAL_ADMIN else identity.limit(info)

    def verify_jwt(self, token: str) -> Optional[Dict[str, Any]]:
        """Verify a JWT token and return its payload."""
        if not JWT_AVAILABLE or not self.jwt_secret:
            return None
        try:
            payload = jwt.decode(token, self.jwt_secret, algorithms=["HS256"])
            return payload
        except Exception:
            return None

    def authenticate(
        self, auth_token: Optional[str] = None
    ) -> Optional[Dict[str, Any]]:
        """
        Main authentication entry point.
        Returns user/role info if authenticated, None otherwise.
        """
        if not self.auth_enabled:
            return {"role": "admin", "auth_disabled": True}

        if not auth_token:
            return None

        # 1. Try API key
        api_key_info = self.verify_api_key(auth_token)
        if api_key_info:
            return api_key_info

        # 2. Try a login token
        claims = self.verify_jwt(auth_token)
        if claims and claims.get("device"):
            return identity.current(claims)
        if claims and claims.get("sub"):
            return self._limited(claims)

        return claims

    def authorize(
        self, auth_info: Dict[str, Any], required_role: str = "operator"
    ) -> bool:
        """
        Check if authenticated identity has the required role.
        Roles: admin > operator > viewer
        """
        if not self.auth_enabled:
            return True

        role = auth_info.get("role", "viewer")
        role_hierarchy = {"admin": 3, "operator": 2, "viewer": 1}
        required_level = role_hierarchy.get(required_role, 1)
        user_level = role_hierarchy.get(role, 0)
        return user_level >= required_level

    def can_use_workspace(self, user: Dict[str, Any], workspace: str) -> bool:
        """Admins can use all of them, other people the ones they were given."""
        if workspace in SHARED_WORKSPACES or self.authorize(user, "admin"):
            return True
        # look the key up again: a login token only has its hash
        key = str(user.get("sub", "")).removeprefix("api-key:")
        return workspace in self.api_keys.get(key, {}).get("workspaces", [])

    @classmethod
    def generate_api_key(cls) -> str:
        """Generate a new secure API key."""
        return secrets.token_urlsafe(32)

    @classmethod
    def generate_jwt(
        cls,
        user_id: str,
        role: str,
        secret: str,
        expires_in_hours: int = 24,
        device: str = "",
    ) -> str:
        """Generate a JWT token for a user."""
        if not JWT_AVAILABLE:
            raise ImportError("PyJWT not installed. Run: pip install PyJWT")
        payload = {
            "sub": user_id,
            "role": role,
            "exp": datetime.now(timezone.utc)
            + timedelta(hours=expires_in_hours),
            "iat": datetime.now(timezone.utc),
        }
        if device:
            payload["device"] = device
        return jwt.encode(payload, secret, algorithm="HS256")
