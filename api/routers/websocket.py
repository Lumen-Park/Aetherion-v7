"""
Live council votes. The page connects, sends its token as the first message
(browsers can't add headers here, and a token in the URL ends up in logs),
then gets the newest session and every update after that.
"""

import asyncio
import json

import redis
import redis.asyncio as async_redis
from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from api.tasks import history
from core.auth import AuthManager

router = APIRouter()
LOGIN_TIMEOUT = 10
HEARTBEAT = 20


def public(session: dict) -> dict:
    session = {k: v for k, v in session.items() if k != "owner"}
    return {"type": "session", "session": session}


async def sign_in(websocket: WebSocket):
    """The user, or None if the first message has no valid token."""
    try:
        first = await asyncio.wait_for(
            websocket.receive_json(), timeout=LOGIN_TIMEOUT
        )
        token = first.get("token")
    except (asyncio.TimeoutError, ValueError, AttributeError, KeyError):
        return None
    return await asyncio.to_thread(AuthManager().authenticate, token)


async def forward_votes(websocket: WebSocket, user: dict):
    client = async_redis.from_url(history.REDIS_URL, socket_connect_timeout=2)
    try:
        async with client.pubsub() as channel:
            # listen first, then read the newest session: no vote gets lost
            await channel.subscribe(history.CHANNEL)
            session = await asyncio.to_thread(history.latest_session, user)
            await websocket.send_json(
                public(session) if session else {"type": "waiting"}
            )
            while True:
                message = await channel.get_message(
                    ignore_subscribe_messages=True, timeout=HEARTBEAT
                )
                if message is None:
                    await websocket.send_json({"type": "heartbeat"})
                    continue
                session = json.loads(message["data"])
                if history.can_see(session, user):
                    await websocket.send_json(public(session))
    finally:
        await client.aclose()


async def until_closed(websocket: WebSocket):
    while True:
        await websocket.receive_text()


@router.websocket("/deliberation")
async def deliberation_stream(websocket: WebSocket):
    await websocket.accept()
    jobs = []
    try:
        user = await sign_in(websocket)
        if not user:
            await websocket.close(code=4401, reason="Please sign in again")
            return
        jobs = [
            asyncio.create_task(forward_votes(websocket, user)),
            asyncio.create_task(until_closed(websocket)),
        ]
        done, _ = await asyncio.wait(
            jobs, return_when=asyncio.FIRST_COMPLETED
        )
        for job in done:
            job.result()
    except WebSocketDisconnect:
        pass
    except redis.RedisError:
        await websocket.close(code=1013, reason="Redis is not running")
    finally:
        for job in jobs:
            job.cancel()
        await asyncio.gather(*jobs, return_exceptions=True)
