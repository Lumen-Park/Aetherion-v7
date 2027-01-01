#!/usr/bin/env python3
"""
Encrypt a password or API key for your .env file.

    export ASCH_MASTER_KEY="some long password"
    python scripts/encrypt_secrets.py
"""

import getpass
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from utils.secrets import SecretsManager

if not os.getenv("ASCH_MASTER_KEY"):
    sys.exit("Set ASCH_MASTER_KEY first (see the top of this file).")

secret = getpass.getpass("Secret to encrypt (hidden while you type): ")
print("Paste this into .env:", SecretsManager.encrypt(secret))
