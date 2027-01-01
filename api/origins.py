"""
Which websites may talk to this server.

With login off everyone who reaches the API is an admin, and that includes any
website open in your browser. CORS only hides the answers from them: it doesn't
stop a POST, and it doesn't cover WebSockets at all. So check the Origin here.
"""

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
