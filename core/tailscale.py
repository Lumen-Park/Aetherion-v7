"""
A private https address for this computer: python run.py --anywhere

Tailscale connects your own devices with each other and encrypts everything
between them. "tailscale serve" gives Asch an https address that only they can
open, so Asch itself keeps listening on this computer only.
"""

import json
import os
import shutil
import subprocess

MAC_APP = "/Applications/Tailscale.app/Contents/MacOS/Tailscale"


class NotReady(Exception):
    """Says what to do about it."""


def _program() -> str:
    found = shutil.which("tailscale")
    if not found and os.path.exists(MAC_APP):
        found = MAC_APP
    if not found:
        raise NotReady(
            "Tailscale isn't installed. Get it from https://tailscale.com/"
            "download, on this computer and on your phone, and sign in to the "
            "same account on both."
        )
    return found


def _ask(*command: str) -> dict:
    done = subprocess.run(
        [_program(), *command, "--json"],
        capture_output=True,
        text=True,
        timeout=20,
    )
    try:
        return json.loads(done.stdout or "{}") or {}
    except ValueError:
        return {}


def open_address(port: int) -> tuple:
    """The https address, and whether we made it (so we clean it up too)."""
    status = _ask("status")
    if status.get("BackendState") != "Running":
        raise NotReady("Tailscale isn't connected. Open it and sign in.")
    name = (status.get("Self") or {}).get("DNSName", "").rstrip(".")
    if not name:
        raise NotReady(
            "Tailscale has no name for this computer. Turn on MagicDNS at "
            "https://login.tailscale.com/admin/dns"
        )
    address = f"https://{name}"

    # don't replace something else you share there
    shared = (_ask("serve", "status").get("Web") or {}).get(f"{name}:443")
    if shared:
        root = (shared.get("Handlers") or {}).get("/", {}).get("Proxy", "")
        if root.endswith(f":{port}"):
            return address, False
        raise NotReady(
            f"{address} already shows something else. Turn that off first: "
            "tailscale serve --https=443 off"
        )

    # its output stays visible: the first time it shows a link to allow https
    done = subprocess.run([_program(), "serve", "--bg", str(port)])
    if done.returncode:
        raise NotReady(
            "Tailscale couldn't make the address, see above. On Linux you may "
            "have to run this once: sudo tailscale set --operator=$USER"
        )
    return address, True


def close_address() -> None:
    subprocess.run(
        [_program(), "serve", "--https=443", "off"], capture_output=True
    )
