"""Transactional review sessions with role checks and a verifiable event chain."""

import hashlib
import json
import time
import uuid
from datetime import datetime, timezone

from domains.physics_math import domain_pack


class ReviewError(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


def digest(value):
    return hashlib.sha256(
        json.dumps(
            value, sort_keys=True, separators=(",", ":"), ensure_ascii=False
        ).encode()
    ).hexdigest()


class ReviewStore:
    def __init__(self, store):
        self.store = store
        with store.connect() as db:
            db.executescript("""
                CREATE TABLE IF NOT EXISTS council_reviews (
                    id TEXT PRIMARY KEY, owner TEXT NOT NULL, conversation_id TEXT NOT NULL,
                    artifact_id TEXT NOT NULL, version INTEGER NOT NULL, state TEXT NOT NULL,
                    FOREIGN KEY(conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
                );
                CREATE INDEX IF NOT EXISTS council_review_owner ON council_reviews(owner);
                CREATE TABLE IF NOT EXISTS council_review_events (
                    review_id TEXT NOT NULL, sequence INTEGER NOT NULL, event TEXT NOT NULL,
                    payload TEXT NOT NULL, previous_hash TEXT NOT NULL, hash TEXT NOT NULL,
                    request_id TEXT, request_hash TEXT,
                    PRIMARY KEY(review_id, sequence), UNIQUE(review_id, request_id),
                    FOREIGN KEY(review_id) REFERENCES council_reviews(id) ON DELETE CASCADE
                );
            """)

    @staticmethod
    def role(state, actor):
        return (
            "chair" if state["owner"] == actor else state["members"].get(actor)
        )

    def get(self, identifier, actor):
        with self.store.connect() as db:
            row = db.execute(
                "SELECT state FROM council_reviews WHERE id=?", (identifier,)
            ).fetchone()
        if not row:
            raise ReviewError(404, "Review not found")
        state = json.loads(row[0])
        if not self.role(state, actor):
            raise ReviewError(404, "Review not found")
        return state

    def list(self, actor):
        with self.store.connect() as db:
            rows = db.execute(
                "SELECT state FROM council_reviews WHERE owner=? OR EXISTS (SELECT 1 FROM json_each(council_reviews.state, '$.members') WHERE key=?) ORDER BY rowid DESC LIMIT 100",
                (actor, actor),
            ).fetchall()
        return [
            state
            for row in rows
            if self.role(state := json.loads(row[0]), actor)
        ][:100]

    def create(self, actor, conversation, artifact_id, revision, domain):
        artifact = self.store.get_artifact(actor, conversation, artifact_id)
        if not artifact:
            raise ReviewError(404, "Document not found")
        if artifact["revision"] != revision:
            raise ReviewError(
                409,
                "The document changed. Reload it before creating a review.",
            )
        pack = domain_pack(domain)
        state = {
            "id": str(uuid.uuid4()),
            "owner": actor,
            "conversation_id": conversation,
            "artifact_id": artifact_id,
            "version": 1,
            "status": "DRAFT",
            "domain": domain,
            "pack": pack,
            "document": {
                key: artifact[key] for key in ("title", "content", "revision")
            },
            "document_hash": digest(
                {
                    key: artifact[key]
                    for key in ("title", "content", "revision")
                }
            ),
            "questions": [],
            "votes": [],
            "members": {},
            "schedule": None,
            "decision": None,
            "created_at": time.time(),
            "updated_at": time.time(),
        }
        with self.store.connect() as db:
            db.execute("BEGIN IMMEDIATE")
            db.execute(
                "INSERT INTO council_reviews VALUES (?,?,?,?,?,?)",
                (
                    state["id"],
                    actor,
                    conversation,
                    artifact_id,
                    1,
                    json.dumps(state),
                ),
            )
            self._event(
                db,
                state,
                "review.created",
                actor,
                {"domain": domain, "document_hash": state["document_hash"]},
            )
        return state

    def _event(
        self, db, state, event, actor, data, request_id=None, request_hash=None
    ):
        last = db.execute(
            "SELECT sequence, hash FROM council_review_events WHERE review_id=? ORDER BY sequence DESC LIMIT 1",
            (state["id"],),
        ).fetchone()
        sequence, previous = (last[0] + 1, last[1]) if last else (1, "0" * 64)
        payload = {
            "actor": actor,
            "timestamp": time.time(),
            "version": state["version"],
            "data": data,
        }
        hashed = {
            "review_id": state["id"],
            "sequence": sequence,
            "event": event,
            "payload": payload,
            "previous_hash": previous,
        }
        db.execute(
            "INSERT INTO council_review_events VALUES (?,?,?,?,?,?,?,?)",
            (
                state["id"],
                sequence,
                event,
                json.dumps(payload),
                previous,
                digest(hashed),
                request_id,
                request_hash,
            ),
        )

    def events(self, identifier, actor, after=0):
        self.get(identifier, actor)
        with self.store.connect() as db:
            rows = db.execute(
                "SELECT sequence,event,payload,previous_hash,hash FROM council_review_events WHERE review_id=? AND sequence>? ORDER BY sequence LIMIT 200",
                (identifier, after),
            ).fetchall()
        return [
            {**dict(row), "payload": json.loads(row["payload"])}
            for row in rows
        ]

    def apply(self, identifier, actor, action, version, data, request_id):
        with self.store.connect() as db:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute(
                "SELECT state FROM council_reviews WHERE id=?", (identifier,)
            ).fetchone()
            state = json.loads(row[0]) if row else None
            if not state or not self.role(state, actor):
                raise ReviewError(404, "Review not found")
            request_hash = digest(
                {
                    "actor": actor,
                    "action": action,
                    "data": data,
                    "version": version,
                }
            )
            previous = db.execute(
                "SELECT request_hash FROM council_review_events WHERE review_id=? AND request_id=?",
                (identifier, request_id),
            ).fetchone()
            if previous:
                if previous[0] != request_hash:
                    raise ReviewError(
                        409,
                        "Request identifier was reused with different content",
                    )
                return state
            if state["version"] != version:
                raise ReviewError(
                    409, "Review changed. Refresh before acting."
                )
            self._change(state, actor, action, data)
            state["version"] += 1
            state["updated_at"] = time.time()
            db.execute(
                "UPDATE council_reviews SET version=?,state=? WHERE id=?",
                (state["version"], json.dumps(state), identifier),
            )
            self._event(
                db, state, action, actor, data, request_id, request_hash
            )
        return state

    def _change(self, state, actor, action, data):
        for field in (
            "identity",
            "role",
            "at",
            "kind",
            "text",
            "question_id",
            "note",
        ):
            if field in data and not isinstance(data[field], str):
                raise ReviewError(422, f"{field} must be text")
        role = self.role(state, actor)
        if action in {"question", "answer"}:
            self._question(state, actor, role, action, data)
            return
        if role not in {"chair", "approver"} or (
            action in {"invite", "revoke"} and role != "chair"
        ):
            raise ReviewError(403, "This action requires a review approver")
        if action == "revoke":
            state["members"].pop(data.get("identity", ""), None)
        elif action == "pause":
            self._require_state(state, {"DELIBERATING"})
            state["status"], state["votes"] = "QUESTIONS", []
        elif action == "invite":
            target, assigned = data.get("identity", ""), data.get("role", "")
            if (
                not target
                or len(target) > 200
                or assigned
                not in {
                    "observer",
                    "reviewer",
                    "presenter",
                    "approver",
                    "auditor",
                }
            ):
                raise ReviewError(
                    422, "Provide a valid workspace identity and review role"
                )
            if len(state["members"]) >= 100 and target not in state["members"]:
                raise ReviewError(422, "This review already has 100 members")
            state["members"][target] = assigned
        elif action == "start":
            self._require_state(state, {"DRAFT", "SCHEDULED", "WAITLISTED"})
            if (
                state["schedule"]
                and state["schedule"]["timestamp"] > time.time()
            ):
                raise ReviewError(409, "The scheduled review is not due yet")
            if len(state["votes"]) == 7:
                state["status"] = "AWAITING_HUMAN"
                return
            state["status"] = "QUESTIONS"
            state["questions"] = [
                {
                    "id": str(uuid.uuid4()),
                    "seat": seat["id"],
                    "role": seat["role"],
                    "text": seat["question"],
                    "origin": "domain_rubric",
                    "answer": None,
                }
                for seat in state["pack"]["seats"]
            ]
            state["votes"] = []
        elif action == "deliberate":
            self._require_state(state, {"QUESTIONS"})
            if any(
                not question["answer"]
                for question in state["questions"]
                if question.get("seat")
            ):
                raise ReviewError(
                    409,
                    "Answer the seven primary questions before deliberation",
                )
            state["status"] = "DELIBERATING"
            state.pop("error", None)
        elif action in {"approve", "reject", "waitlist"}:
            self._require_state(state, {"AWAITING_HUMAN"})
            artifact = self.store.get_artifact(
                state["owner"], state["conversation_id"], state["artifact_id"]
            )
            if (
                not artifact
                or artifact["revision"] != state["document"]["revision"]
            ):
                raise ReviewError(
                    409,
                    "The source document changed. Create a new review for its latest revision.",
                )
            state["status"] = {
                "approve": "APPROVED",
                "reject": "REJECTED",
                "waitlist": "WAITLISTED",
            }[action]
            state["decision"] = {
                "actor": actor,
                "action": action,
                "timestamp": time.time(),
                "document_hash": state["document_hash"],
                "note": str(data.get("note", ""))[:2000],
            }
        elif action == "schedule":
            self._require_state(
                state, {"DRAFT", "WAITLISTED", "AWAITING_HUMAN"}
            )
            try:
                when = datetime.fromisoformat(
                    data.get("at", "").replace("Z", "+00:00")
                )
                if when.tzinfo is None:
                    raise ValueError("Time zone required")
                timestamp = when.timestamp()
            except (ValueError, TypeError) as error:
                raise ReviewError(
                    422, "Use a date and time with an explicit time zone"
                ) from error
            if not time.time() < timestamp <= time.time() + 365 * 86400:
                raise ReviewError(422, "Choose a future time within one year")
            if data.get("kind", "full") not in {"quick", "full"}:
                raise ReviewError(422, "Unknown review slot")
            state["schedule"] = {
                "at": when.astimezone(timezone.utc).isoformat(),
                "timestamp": timestamp,
                "kind": data.get("kind", "full"),
                "minutes": 5 if data.get("kind") == "quick" else 60,
            }
            state["status"] = "SCHEDULED"
        elif action == "archive":
            self._require_state(state, {"APPROVED", "REJECTED", "WAITLISTED"})
            state["status"] = "ARCHIVED"
        else:
            raise ReviewError(422, "Unknown review action")

    @staticmethod
    def _require_state(state, allowed):
        if state["status"] not in allowed:
            raise ReviewError(
                409, "Action is not available in the current review state"
            )

    def _question(self, state, actor, role, action, data):
        self._require_state(state, {"QUESTIONS"})
        text = str(data.get("text", "")).strip()
        if not text or len(text) > 4000:
            raise ReviewError(422, "Use between 1 and 4000 characters")
        if action == "question":
            if role not in {"chair", "reviewer", "approver"}:
                raise ReviewError(403, "Department reviewer role required")
            if len(state["questions"]) >= 40:
                raise ReviewError(422, "Question queue is full")
            state["questions"].append(
                {
                    "id": str(uuid.uuid4()),
                    "role": "Department reviewer",
                    "text": text,
                    "actor": actor,
                    "answer": None,
                    "origin": "department",
                }
            )
        else:
            if role not in {"chair", "presenter"}:
                raise ReviewError(403, "Presenter role required")
            question = next(
                (
                    item
                    for item in state["questions"]
                    if item["id"] == data.get("question_id")
                ),
                None,
            )
            if not question:
                raise ReviewError(404, "Question not found")
            question["answer"] = {
                "text": text,
                "actor": actor,
                "timestamp": time.time(),
            }

    def record_vote(self, identifier, vote):
        with self.store.connect() as db:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute(
                "SELECT state FROM council_reviews WHERE id=?", (identifier,)
            ).fetchone()
            if not row:
                return
            state = json.loads(row[0])
            if state["status"] != "DELIBERATING":
                return
            if any(item["seat"] == vote["seat"] for item in state["votes"]):
                return
            state["votes"].append(vote)
            if len(state["votes"]) == 7:
                state["status"] = "AWAITING_HUMAN"
            state["version"] += 1
            state["updated_at"] = time.time()
            db.execute(
                "UPDATE council_reviews SET version=?,state=? WHERE id=?",
                (state["version"], json.dumps(state), identifier),
            )
            self._event(db, state, "vote_cast", "judge:" + vote["seat"], vote)

    def interrupt(self, identifier, message):
        with self.store.connect() as db:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute(
                "SELECT state FROM council_reviews WHERE id=?", (identifier,)
            ).fetchone()
            if not row:
                return
            state = json.loads(row[0])
            if state["status"] != "DELIBERATING":
                return
            state["status"], state["error"] = "QUESTIONS", message
            state["votes"] = []
            state["version"] += 1
            db.execute(
                "UPDATE council_reviews SET version=?,state=? WHERE id=?",
                (state["version"], json.dumps(state), identifier),
            )
            self._event(
                db, state, "review.interrupted", "system", {"message": message}
            )
