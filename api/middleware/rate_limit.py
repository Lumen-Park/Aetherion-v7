import os
import time

from starlette.concurrency import run_in_threadpool
from starlette.responses import JSONResponse

DEFAULT_LIMIT = 120


class RateLimiter:
    """
    Limits /api requests per IP. Uses Redis so every worker shares the same
    count, and falls back to memory (per worker) when Redis isn't there.

    Static files and health checks are not counted, otherwise just opening
    the dashboard eats half of the limit.
    """

    def __init__(self, app, requests_per_minute: int = None):
        self.app = app
        self.requests_per_minute = requests_per_minute or int(
            os.getenv("RATE_LIMIT_REQUESTS_PER_MINUTE", DEFAULT_LIMIT)
        )
        self.window = 60  # seconds
        self._memory = {}
        self._redis = self._connect()

    def _connect(self):
        try:
            import redis

            url = os.getenv("CELERY_BROKER_URL", "redis://localhost:6379/0")
            client = redis.from_url(
                url, socket_connect_timeout=1, socket_timeout=1
            )
            client.ping()
            return client
        except Exception:
            return None

    async def __call__(self, scope, receive, send):
        if (
            scope["type"] != "http"
            or not scope["path"].startswith("/api/")
            or os.getenv("AETHERION_TEST_MODE") == "true"
        ):
            await self.app(scope, receive, send)
            return

        ip = scope["client"][0] if scope.get("client") else "unknown"
        if await run_in_threadpool(self._allow, ip):
            await self.app(scope, receive, send)
            return

        response = JSONResponse(
            {"detail": "Rate limit exceeded. Try again in a minute."},
            status_code=429,
            headers={"Retry-After": str(self.window)},
        )
        await response(scope, receive, send)

    def _allow(self, ip: str) -> bool:
        now = time.time()
        if self._redis:
            try:
                return self._allow_redis(ip, now)
            except Exception:
                pass  # Redis died, memory is better than nothing
        return self._allow_memory(ip, now)

    def _allow_redis(self, ip: str, now: float) -> bool:
        key = f"rate_limit:{ip}"
        self._redis.zremrangebyscore(key, 0, now - self.window)
        if self._redis.zcard(key) >= self.requests_per_minute:
            return False
        self._redis.zadd(key, {f"{now}:{os.urandom(8).hex()}": now})
        self._redis.expire(key, self.window)
        return True

    def _allow_memory(self, ip: str, now: float) -> bool:
        recent = [t for t in self._memory.get(ip, []) if now - t < self.window]
        allowed = len(recent) < self.requests_per_minute
        if allowed:
            recent.append(now)
        self._memory[ip] = recent
        return allowed
