"""End-to-end role and ordering checks for the college handoff."""

import sqlite3
import tempfile
import unittest
import uuid
from contextlib import contextmanager
from pathlib import Path

from institution.registry import CATALOG
from institution.reviews import ReviewError, ReviewStore


class FakeArtifactStore:
    def __init__(self, path):
        self.path = str(path)
        with self.connect() as db:
            db.execute("CREATE TABLE conversations (id TEXT PRIMARY KEY)")
            db.execute("INSERT INTO conversations VALUES ('conversation')")

    @contextmanager
    def connect(self):
        db = sqlite3.connect(self.path)
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA foreign_keys=ON")
        try:
            yield db
            db.commit()
        finally:
            db.close()

    def get_artifact(self, owner, conversation, artifact):
        if (owner, conversation, artifact) == (
            "chair",
            "conversation",
            "artifact",
        ):
            return {
                "title": "Shared work",
                "content": "Evidence and code",
                "revision": 1,
            }
        return None


class HandoffTest(unittest.TestCase):
    def test_every_catalog_college_can_join_one_review(self):
        with tempfile.TemporaryDirectory() as temp:
            store = ReviewStore(FakeArtifactStore(Path(temp) / "reviews.db"))
            state = store.create(
                "chair", "conversation", "artifact", 1, "general"
            )
            by_college = {}
            for agent in CATALOG.values():
                by_college.setdefault(agent.college, agent.id)
            self.assertEqual(len(by_college), 14)
            colleges = []
            for index, (name, agent) in enumerate(sorted(by_college.items())):
                peers = [f"peer-{index}-{seat}" for seat in range(3)]
                for peer in peers:
                    state = store.apply(
                        state["id"],
                        "chair",
                        "invite",
                        state["version"],
                        {"identity": peer, "role": "peer_reviewer"},
                        str(uuid.uuid4()),
                    )
                colleges.append(
                    {"name": name, "agents": [agent], "peer_ids": peers}
                )
            state = store.apply(
                state["id"],
                "chair",
                "configure_handoff",
                state["version"],
                {"colleges": colleges},
                str(uuid.uuid4()),
            )
            self.assertEqual(len(state["handoff"]["colleges"]), 14)
            self.assertEqual(
                sum(len(c["peer_ids"]) for c in state["handoff"]["colleges"]),
                42,
            )

    def test_two_colleges_need_peer_president_clerk_and_presenters(self):
        with tempfile.TemporaryDirectory() as temp:
            store = ReviewStore(FakeArtifactStore(Path(temp) / "reviews.db"))
            state = store.create(
                "chair", "conversation", "artifact", 1, "general"
            )

            def act(actor, action, data=None):
                nonlocal state
                state = store.apply(
                    state["id"],
                    actor,
                    action,
                    state["version"],
                    data or {},
                    str(uuid.uuid4()),
                )

            for identity, role in [
                (f"p{i}", "peer_reviewer") for i in range(1, 7)
            ] + [
                ("president", "president"),
                ("clerk", "clerk"),
                ("presenter", "presenter"),
            ]:
                act("chair", "invite", {"identity": identity, "role": role})
            act(
                "chair",
                "configure_handoff",
                {
                    "colleges": [
                        {
                            "name": "Natural Sciences",
                            "agents": ["PhysicistAgent"],
                            "peer_ids": ["p1", "p2", "p3"],
                        },
                        {
                            "name": "Engineering",
                            "agents": ["SystemsArchitectAgent", "DevOpsAgent"],
                            "peer_ids": ["p4", "p5", "p6"],
                        },
                    ]
                },
            )
            with self.assertRaises(ReviewError):
                act("chair", "start")
            with self.assertRaises(ReviewError):
                act("clerk", "clerk_deliver")
            for i in range(1, 7):
                act(
                    f"p{i}",
                    "peer_vote",
                    {
                        "college": (
                            "Natural Sciences" if i <= 3 else "Engineering"
                        ),
                        "verdict": "approve",
                    },
                )
            act("president", "president_submit")
            act("clerk", "clerk_deliver")
            self.assertEqual(state["handoff"]["delivered"]["copies"], 6)
            with self.assertRaises(ReviewError):
                act(
                    "presenter",
                    "present",
                    {
                        "college": "Engineering",
                        "agent": "SystemsArchitectAgent",
                        "text": "Out of order",
                    },
                )
            for college, agent in [
                ("Natural Sciences", "PhysicistAgent"),
                ("Engineering", "SystemsArchitectAgent"),
                ("Engineering", "DevOpsAgent"),
            ]:
                act(
                    "presenter",
                    "present",
                    {
                        "college": college,
                        "agent": agent,
                        "text": "Contribution and evidence",
                    },
                )
            act("chair", "start")
            self.assertEqual(state["status"], "QUESTIONS")
            self.assertEqual(len(state["questions"]), 7)
            self.assertEqual(
                len(store.events(state["id"], "chair")), state["version"]
            )


if __name__ == "__main__":
    unittest.main()
