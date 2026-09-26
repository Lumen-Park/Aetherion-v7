"""Transactional review sessions with role checks and a verifiable event chain."""

import hashlib
import json
import time
import uuid
from datetime import datetime, timezone

from domains.physics_math import domain_pack
from institution.registry import CATALOG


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
            "handoff": {"colleges": [], "president": None, "delivered": None, "presentations": []},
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
            "college",
            "agent",
        ):
            if field in data and not isinstance(data[field], str):
                raise ReviewError(422, f"{field} must be text")
        role = self.role(state, actor)
        if action in {"configure_handoff", "peer_vote", "president_submit", "clerk_deliver", "present"}:
            self._handoff(state, actor, role, action, data)
            return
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
                    "peer_reviewer",
                    "president",
                    "clerk",
                }
            ):
                raise ReviewError(
                    422, "Provide a valid workspace identity and review role"
                )
            if len(state["members"]) >= 256 and target not in state["members"]:
                raise ReviewError(422, "This review already has 256 members")
            state["members"][target] = assigned
        elif action == "start":
            self._require_state(state, {"DRAFT", "SCHEDULED", "WAITLISTED"})
            handoff = state.get("handoff", {})
            if handoff.get("colleges") and (
                not handoff.get("delivered")
                or len(handoff.get("presentations", [])) != sum(len(c["agents"]) for c in handoff["colleges"])
            ):
                raise ReviewError(409, "Complete college approval, chamber delivery, and each agent presentation first")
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

    def _handoff(self, state, actor, role, action, data):
        self._require_state(state, {"DRAFT"})
        flow = state.setdefault("handoff", {"colleges": [], "president": None, "delivered": None, "presentations": []})
        if action == "configure_handoff":
            if role != "chair":
                raise ReviewError(403, "Chair role required")
            colleges = data.get("colleges")
            known_colleges = {agent.college for agent in CATALOG.values()}
            if not isinstance(colleges, list) or not 1 <= len(colleges) <= len(known_colleges):
                raise ReviewError(422, f"Provide one to {len(known_colleges)} participating colleges")
            clean = []
            names = set()
            assigned_peers = set()
            for item in colleges:
                if not isinstance(item, dict):
                    raise ReviewError(422, "Invalid college")
                name, agents, peers = item.get("name"), item.get("agents"), item.get("peer_ids")
                if not isinstance(name, str) or name not in known_colleges or name in names:
                    raise ReviewError(422, "Choose each college once from the institution catalog")
                if not isinstance(agents, list) or not 1 <= len(agents) <= 12 or any(not isinstance(a, str) or not a.strip() or len(a) > 80 for a in agents):
                    raise ReviewError(422, "Each college needs one to twelve named agents")
                if len(set(agents)) != len(agents) or any(a not in CATALOG or CATALOG[a].college != name for a in agents):
                    raise ReviewError(422, "Contributing agents must belong to their selected college")
                if not isinstance(peers, list) or len(peers) != 3 or len(set(peers)) != 3 or any(not isinstance(p, str) or not p.strip() or len(p) > 200 for p in peers):
                    raise ReviewError(422, "Each college needs three distinct peer identities")
                if any(state["members"].get(p) != "peer_reviewer" for p in peers):
                    raise ReviewError(422, "Invite all three peer identities as peer reviewers first")
                if assigned_peers.intersection(peers):
                    raise ReviewError(422, "Each college needs its own three peer reviewers")
                names.add(name)
                assigned_peers.update(peers)
                clean.append({"name": name.strip(), "agents": [a.strip() for a in agents], "peer_ids": peers, "votes": []})
            flow.update({"colleges": clean, "president": None, "delivered": None, "presentations": []})
        elif action == "peer_vote":
            if role != "peer_reviewer":
                raise ReviewError(403, "Peer reviewer role required")
            college = next((c for c in flow["colleges"] if c["name"] == data.get("college")), None)
            if not college or actor not in college["peer_ids"]:
                raise ReviewError(403, "You are not assigned to this college")
            if any(v["actor"] == actor for v in college["votes"]):
                raise ReviewError(409, "Peer decision already recorded")
            if data.get("verdict") not in {"approve", "return"}:
                raise ReviewError(422, "Choose approve or return")
            college["votes"].append({"actor": actor, "verdict": data["verdict"], "note": str(data.get("note", ""))[:1000], "at": time.time()})
        elif action == "president_submit":
            if role != "president" or not flow["colleges"]:
                raise ReviewError(403, "President role and configured colleges required")
            if any(len(c["votes"]) != 3 or any(v["verdict"] != "approve" for v in c["votes"]) for c in flow["colleges"]):
                raise ReviewError(409, "All three peers in every college must approve")
            if flow["president"]:
                raise ReviewError(409, "Dossiers already submitted")
            flow["president"] = {"actor": actor, "at": time.time(), "colleges": [c["name"] for c in flow["colleges"]]}
        elif action == "clerk_deliver":
            if role != "clerk" or not flow["president"]:
                raise ReviewError(403, "Clerk role and president submission required")
            if flow["delivered"]:
                raise ReviewError(409, "Dossier already delivered")
            flow["delivered"] = {"actor": actor, "at": time.time(), "original_to": "chair", "copies": 6, "document_hash": state["document_hash"]}
        elif action == "present":
            if role not in {"chair", "presenter"} or not flow["delivered"]:
                raise ReviewError(403, "Presenter role and chamber delivery required")
            agent = data.get("agent")
            expected = [(c["name"], a) for c in flow["colleges"] for a in c["agents"]]
            index = len(flow["presentations"])
            if index >= len(expected) or tuple(expected[index]) != (data.get("college"), agent):
                raise ReviewError(409, "Agents must present in dossier order, once each")
            summary = data.get("text")
            if not isinstance(summary, str) or not summary.strip() or len(summary) > 4000:
                raise ReviewError(422, "Presentation needs a summary under 4000 characters")
            flow["presentations"].append({"college": data["college"], "agent": agent, "text": summary.strip(), "actor": actor, "at": time.time()})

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
