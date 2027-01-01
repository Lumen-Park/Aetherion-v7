#!/usr/bin/env python3
"""
Make a login key. Everyone needs their own:

    python scripts/generate_api_key.py           # an admin, for you
    python scripts/generate_api_key.py viewer    # someone you invite
"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from core.auth import AuthManager

role = sys.argv[1] if len(sys.argv) > 1 else "admin"
if role not in ("admin", "operator", "viewer"):
    sys.exit("The role has to be admin, operator or viewer.")
key = AuthManager.generate_api_key()
print(f"Generated API Key: {key}")
print("\nAdd to .env (put a comma between keys):")
print(f"ASCH_API_KEYS={key}:{role}")
