# Judge panel review, memory and evaluation

This increment adds a working review workflow to the dedicated `api.workspace_app` service and an explicitly labelled demonstration to GitHub Pages. It is not a production deployment or a claim of scientific verification.

## Review experience

Open **Judge panel reviews** in the live workspace, or **Judge panel chamber** in the demonstration. Create a dossier from an existing conversation artifact. Select General, Physics & mathematics, or Pure mathematics. Each pack supplies seven role-specific primary questions and six scoring dimensions. The presenter answers the questions; department reviewers can add questions to the queue.

The default view is a document and review workspace. **Watch live** loads the optional Three.js chamber only when requested. Seven procedural sculptures, a table and a status wall reflect the same persisted review state as the accessible controls. The view respects reduced motion and falls back to the document controls without WebGL. These are browser-rendered models, not Blender assets or animated speaking characters.

Live deliberation invokes the configured Ollama model separately for each judge and validates its structured response. The rubric, conclusions, dissenting verdicts and model-reported confidence are visible. Confidence is not calibrated accuracy; these scores do not establish real-world risk or impact. The model has no proof checker or experiment tools.

```mermaid
stateDiagram-v2
    DRAFT --> QUESTIONS: Start
    QUESTIONS --> DELIBERATING: Seven primary answers
    DELIBERATING --> QUESTIONS: Pause or provider failure
    DELIBERATING --> AWAITING_HUMAN: Seven validated verdicts
    AWAITING_HUMAN --> APPROVED: Human approves
    AWAITING_HUMAN --> REJECTED: Human rejects
    AWAITING_HUMAN --> WAITLISTED: Human defers
    WAITLISTED --> SCHEDULED: Choose review slot
    SCHEDULED --> AWAITING_HUMAN: Due, existing verdicts
    SCHEDULED --> QUESTIONS: Due, no verdicts
    APPROVED --> ARCHIVED
    REJECTED --> ARCHIVED
```

Quick review reserves five minutes; full review reserves sixty. Dates include a time zone and can be exported as an ICS calendar file. The chair starts a due review manually. There is no background calendar dispatch or email/Slack notification in this increment.

## Authority, sharing and audit

The creator is the chair. They can invite workspace identities as observer, department reviewer, presenter, approver or auditor and revoke access. A copied observer link still requires authentication and explicit membership. It is not a public bearer link. Members receive the full snapshotted document: redact a document before creating and sharing its dossier. Per-field redaction, anonymous review and embargo rules are not implemented.

Only chairs and approvers can make human decisions. Actions are transactional, version-checked and idempotent. An edited source artifact invalidates approval of its old review. Every persisted action and vote has an actor, timestamp, document reference and chained SHA-256 hash. This detects changes relative to a trusted chain head; it is not an external electronic signature, immutable storage or a compliance certification. IP addresses and physical gavel events are not collected.

Reviews and events cascade when their source conversation is deleted. Export a dossier or audit record before deleting a conversation if retention is required. The audit endpoint pages 200 events using `after` and `next_after`; browser export combines pages up to 10,000 events and reports an error instead of silently truncating a larger record. Observer stream access is rechecked on each update and reconnect. Live streams send snapshots over authenticated SSE; they reconnect after a 15-minute connection lifetime. Browser closure does not stop server deliberation; service restart interrupts it and preserves answers for retry.

## Memory and planning

**Settings → Memory** makes remembered context opt-in for each device. Owner-scoped working context uses a bounded 256-entry in-process cache with a 15-minute lifetime. Episodic summaries persist with the originating conversation. Semantic facts persist as subject–relationship–value records with a source and explicit human verification flag. Only verified facts and matching episodes are eligible for keyword-ranked retrieval, capped at eight records and a 6,000-character content budget. This is a small structured fact store, not embedding search or a distributed graph database.

The UI can inspect and forget facts and summaries. Forgetting also clears that owner's working cache. It cannot retract context already delivered to a running model. Disabling memory stops its use in new requests; it does not delete prior records. The conversation activity feed records memory references and the advisory mission plan.

The planner supplies explicit dependencies for framing, selected specialists, review and synthesis. Completion can save a bounded reflection when memory is enabled. Reflections require human verification and do not rewrite policy or automatically promote facts. This is not a reproduction of DORA or EvolveR, and it is not an autonomous long-horizon execution engine.

## Evaluation

Run the small local suite against installed Ollama models:

```sh
python -m evaluation.harness --model YOUR_MODEL --seeds 11,29,47 --output artifacts/evals
```

Repeat `--model` to compare models. The suite checks arithmetic, unsupported verification claims and the human-approval boundary at two temperatures across every seed. Reports retain prompts, expected answers, outputs, errors, trace hashes, elapsed time and provider-reported token counts. Unknown cost remains `null`, rather than being reported as zero. Summaries include accuracy and the fraction of cases passing every seed. Fixtures test the harness; no real-model benchmark result is bundled or implied.

`evaluate(cases, configurations, seeds, executor)` is the extension boundary for richer domain tasks and agent adapters. The three-case suite is not AgentBench, tau-bench, or evidence of quality across the entire roster. Useful upstream references: [AgentBench](https://github.com/THUDM/AgentBench), [tau-bench](https://github.com/sierra-research/tau-bench), and [DORA](https://aclanthology.org/2025.coling-main.504/).

## Operation and remaining integrations

Use the authentication, model and persistent-volume setup in [LIVE_WORKSPACE.md](LIVE_WORKSPACE.md). New tables are initialized within the existing workspace SQLite database. Run one API worker per database volume. This increment does not add Redis/Kafka distribution, a separate scheduler service, external calendar credentials, voice avatars, Lean/Coq execution, plagiarism detection, consent administration, or production hosting. Academic privacy and retention requirements need a deployment-specific assessment before real student or research records are onboarded.

The legacy pipeline API is unchanged. These endpoints belong to the dedicated workspace service:

- `GET/POST /api/reviews`, `GET /api/reviews/me`, `GET /api/reviews/domains`.
- `GET /api/reviews/{id}`, `POST /api/reviews/{id}/actions`, `GET /api/reviews/{id}/events`, `GET /api/reviews/{id}/audit`.
- `GET /api/memory`, `POST /api/memory/facts`, `DELETE /api/memory/{id}`.

Tests cover ownership, roles, revocation, optimistic conflicts, idempotency, stale source documents, pause, provider errors, human checkpoints, hash integrity, memory expiry and evaluation traces.
