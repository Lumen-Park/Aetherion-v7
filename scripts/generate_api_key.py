#!/usr/bin/env python3
"""Generate a new API key for Aetherion."""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from core.auth import AuthManager

key = AuthManager.generate_api_key()
print(f"Generated API Key: {key}")
print("\nAdd to .env as part of AETHERION_API_KEYS:")
print(f"AETHERION_API_KEYS={key}:admin")
