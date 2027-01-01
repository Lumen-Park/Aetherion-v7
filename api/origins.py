"""
Which websites may talk to this server.

With login off everyone who reaches the API is an admin, and that includes any
website open in your browser. CORS only hides the answers from them: it doesn't
stop a POST, and it doesn't cover WebSockets at all. So check the Origin here.
"""

import ipaddress
from urllib.parse import urlsplit

from starlette.requests import HTTPConnection
from starlette.responses import JSONResponse

DEV_ORIGINS = [
    "http://localhost:3000",
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:8000",
]
SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}


def is_https(connection: HTTPConnection) -> bool:
    """Does the browser see this server on https? A proxy in front tells us in
    a header. Other websites can't send that header, so it's safe to trust."""
    sent = connection.headers.get("x-forwarded-proto", "").lower()
    return connection.scope.get("scheme") in ("https", "wss") or (
        sent.split(",")[0].strip() in ("https", "wss")
    )


def from_this_computer(connection: HTTPConnection) -> bool:
    """Is it someone who sits at the computer Asch runs on?

    The address alone isn't enough. Tailscale and other proxies also connect
    from here, but they add a header. And a website can point its own name to
    127.0.0.1, but then that name is in the Host header."""
    headers = connection.headers
    if any(name.startswith("x-forwarded-") for name in headers.keys()):
        return False
    if "forwarded" in headers or "tailscale-user-login" in headers:
        return False
    try:
        host = urlsplit("//" + headers.get("host", "")).hostname or ""
        asked = ipaddress.ip_address(
            "127.0.0.1" if host == "localhost" else host
        )
        address = ipaddress.ip_address(connection.client.host)
        ours, _ = connection.scope["server"]
    except (ValueError, AttributeError, KeyError, TypeError):
        return False
    if address.is_loopback:
        return asked.is_loopback
    # you opened http://192.168.1.5:8000 on 192.168.1.5 itself
    return str(address) == str(asked) == ours


def allowed(connection: HTTPConnection) -> bool:
    origins = connection.headers.getlist("origin")
    if not origins:
        return True  # not a browser page: curl, scripts, the phone app
    if len(origins) > 1:
        return False
    if origins[0] in DEV_ORIGINS:
        return True
    try:
        origin = urlsplit(origins[0])
    except ValueError:
        return False
    # our own page, whatever name or address you use for this server
    port = {"http": ":80", "https": ":443"}.get(origin.scheme)
    if not port:
        return False
    # anyone on the same wifi can fake an http page with our name on it
    if origin.scheme == "http" and is_https(connection):
        return False
    host = connection.headers.get("host", "").lower()
    return origin.netloc.lower().removesuffix(port) == host.removesuffix(port)


class OriginCheck:
    """Blocks WebSockets and changes that come from other websites."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        risky = scope["type"] == "websocket" or (
            scope["type"] == "http" and scope["method"] not in SAFE_METHODS
        )
        if not risky or allowed(HTTPConnection(scope)):
            await self.app(scope, receive, send)
        elif scope["type"] == "websocket":
            await send({"type": "websocket.close", "code": 1008})
        else:
            answer = JSONResponse(
                {"detail": "Requests from other websites are blocked"},
                status_code=403,
            )
            await answer(scope, receive, send)
