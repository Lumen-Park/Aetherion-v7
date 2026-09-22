"""Scoped memory tiers and bounded context assembly for the workspace service."""

import json
import re
import time
import uuid
from collections import OrderedDict
from threading import RLock


class ContextMemory:
    def __init__(self, store, capacity=256, ttl=900):
        self.store, self.capacity, self.ttl = store, capacity, ttl
        self.working = OrderedDict()
        self.lock = RLock()
        with store.connect() as db:
            db.executescript("""
                CREATE TABLE IF NOT EXISTS memory_episodes (
                    id TEXT PRIMARY KEY, owner TEXT NOT NULL, conversation_id TEXT NOT NULL,
                    summary TEXT NOT NULL, verdict TEXT, created_at REAL NOT NULL,
                    FOREIGN KEY(conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
                );
                CREATE INDEX IF NOT EXISTS memory_episode_owner ON memory_episodes(owner, created_at);
                CREATE TABLE IF NOT EXISTS memory_facts (
                    id TEXT PRIMARY KEY, owner TEXT NOT NULL, subject TEXT NOT NULL,
                    predicate TEXT NOT NULL, object TEXT NOT NULL, source TEXT NOT NULL,
                    verified INTEGER NOT NULL DEFAULT 0, created_at REAL NOT NULL
                );
                CREATE INDEX IF NOT EXISTS memory_fact_owner ON memory_facts(owner);
            """)

    def put_working(self, owner, task, context):
        with self.lock:
            key = (owner, task)
            self.working[key] = (time.monotonic() + self.ttl, context[:16000])
            self.working.move_to_end(key)
            while len(self.working) > self.capacity:
                self.working.popitem(last=False)

    def get_working(self, owner, task):
        with self.lock:
            entry = self.working.get((owner, task))
            if not entry or entry[0] <= time.monotonic():
                self.working.pop((owner, task), None)
                return None
            return entry[1]

    def episode(self, owner, conversation, summary, verdict=None):
        if not self.store.get(owner, conversation):
            raise ValueError("Conversation not found")
        with self.store.connect() as db:
            db.execute(
                "INSERT INTO memory_episodes VALUES (?,?,?,?,?,?)",
                (
                    str(uuid.uuid4()),
                    owner,
                    conversation,
                    summary[:2000],
                    verdict,
                    time.time(),
                ),
            )

    def fact(self, owner, subject, predicate, value, source, verified=False):
        item = {
            "id": str(uuid.uuid4()),
            "owner": owner,
            "subject": subject,
            "predicate": predicate,
            "object": value,
            "source": source,
            "verified": bool(verified),
            "created_at": time.time(),
        }
        with self.store.connect() as db:
            db.execute(
                "INSERT INTO memory_facts VALUES (?,?,?,?,?,?,?,?)",
                tuple(item.values()),
            )
        return item

    def inspect(self, owner):
        with self.store.connect() as db:
            facts = [
                dict(row)
                for row in db.execute(
                    "SELECT * FROM memory_facts WHERE owner=? ORDER BY created_at DESC LIMIT 500",
                    (owner,),
                )
            ]
            episodes = [
                dict(row)
                for row in db.execute(
                    "SELECT * FROM memory_episodes WHERE owner=? ORDER BY created_at DESC LIMIT 100",
                    (owner,),
                )
            ]
        return {"facts": facts, "episodes": episodes}

    def forget(self, owner, identifier):
        with self.store.connect() as db:
            facts = db.execute(
                "DELETE FROM memory_facts WHERE owner=? AND id=?",
                (owner, identifier),
            ).rowcount
            episodes = db.execute(
                "DELETE FROM memory_episodes WHERE owner=? AND id=?",
                (owner, identifier),
            ).rowcount
        with self.lock:
            for key in list(self.working):
                if key[0] == owner:
                    self.working.pop(key, None)
        return bool(facts or episodes)

    def assemble(self, owner, task, query, budget=6000):
        # Keyword ranking is explicit and reproducible; this is not embedding search.
        words = set(re.findall(r"\w+", query.lower()))
        data = self.inspect(owner)
        candidates = []
        for tier, items in (
            ("semantic", data["facts"]),
            ("episodic", data["episodes"]),
        ):
            for item in items:
                if tier == "semantic" and not item["verified"]:
                    continue
                content = (
                    " ".join(
                        item[field]
                        for field in ("subject", "predicate", "object")
                    )
                    if tier == "semantic"
                    else item["summary"]
                )
                relevance = len(
                    words & set(re.findall(r"\w+", content.lower()))
                )
                if relevance:
                    candidates.append(
                        (
                            relevance,
                            item["created_at"],
                            {
                                "tier": tier,
                                "id": item["id"],
                                "content": content,
                            },
                        )
                    )
        candidates.sort(key=lambda item: (item[0], item[1]), reverse=True)
        selected, used = [], 0
        for _, _, item in candidates:
            cost = len(json.dumps(item, ensure_ascii=False))
            if used + cost > budget:
                continue
            selected.append(item)
            used += cost
            if len(selected) == 8:
                break
        self.put_working(owner, task, json.dumps(selected, ensure_ascii=False))
        return {
            "items": selected,
            "characters": used,
            "budget": budget,
            "retrieval": "keyword_overlap",
        }


_memories = {}


def memory_for(store):
    if store.path not in _memories:
        _memories[store.path] = ContextMemory(store)
    return _memories[store.path]
