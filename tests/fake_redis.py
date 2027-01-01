"""The few Redis commands the task history needs, kept in normal dicts."""


def _bytes(value):
    return value if isinstance(value, bytes) else str(value).encode()


class FakeRedis:
    def __init__(self):
        self.values = {}
        self.hashes = {}
        self.sorted = {}
        self.published = []

    def ping(self):
        return True

    def get(self, key):
        return self.values.get(key)

    def setex(self, key, ttl, value):
        self.values[key] = _bytes(value)

    def delete(self, *keys):
        for key in keys:
            self.values.pop(key, None)

    def hset(self, name, key, value):
        self.hashes.setdefault(name, {})[_bytes(key)] = _bytes(value)

    def hget(self, name, key):
        return self.hashes.get(name, {}).get(_bytes(key))

    def hmget(self, name, keys):
        return [self.hget(name, key) for key in keys]

    def hvals(self, name):
        return list(self.hashes.get(name, {}).values())

    def hdel(self, name, key):
        self.hashes.get(name, {}).pop(_bytes(key), None)

    def zadd(self, name, scores):
        items = self.sorted.setdefault(name, {})
        items.update({_bytes(key): score for key, score in scores.items()})

    def zrem(self, name, key):
        self.sorted.get(name, {}).pop(_bytes(key), None)

    def zrange(self, name, start, end):
        items = self.sorted.get(name, {})
        ordered = sorted(items, key=items.get)
        return ordered[start:] if end == -1 else ordered[start : end + 1]

    def zrevrange(self, name, start, end):
        return self.zrange(name, 0, -1)[::-1]

    def zremrangebyrank(self, name, start, end):
        for key in self.zrange(name, start, end):
            self.zrem(name, key)

    def publish(self, channel, data):
        self.published.append(data)
