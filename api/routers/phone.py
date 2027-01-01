"""The address the phone app needs. The dashboard shows it as a QR code."""

import os
import socket

from fastapi import APIRouter, Depends

from api.dependencies import get_current_user

router = APIRouter()

LOCAL_ONLY = ("", "localhost", "127.0.0.1", "::1")


def wifi_address() -> str:
    """This computer's address on the local network, or "" without one."""
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
        try:
            # UDP, so this sends nothing. It only picks the right network card.
            sock.connect(("10.255.255.255", 1))
            address = sock.getsockname()[0]
        except OSError:
            return ""
    return "" if address.startswith("127.") else address


@router.get("/phone")
def phone(user: dict = Depends(get_current_user)):
    """The https address if there is one. Empty if the server only listens on
    this computer. run.py sets ASCH_HOST and ASCH_PORT; without them (Docker, a
    cloud server) we can't know."""
    public = os.getenv("ASCH_PUBLIC_URL", "").rstrip("/")
    if public.startswith("https://"):
        return {"address": public}
    host = os.getenv("ASCH_HOST", "")
    if host in LOCAL_ONLY:
        return {"address": ""}
    if host in ("0.0.0.0", "::"):
        host = wifi_address()
    port = os.getenv("ASCH_PORT", "8000")
    return {"address": host and f"http://{host}:{port}"}
