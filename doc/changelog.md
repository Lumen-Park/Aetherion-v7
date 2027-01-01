# Changelog

## Unreleased - cleanup and fixes

### Added
- Blind checks: groups with their own Asch servers test the same claim, lock their
  answers, and open them together. Asch counts how independent they are. See
  `doc/blind-checks.md`. The first one is open for anyone:
  `doc/first-blind-check.md`.
- Accounts without any outside service: every device has its own secret key, with a
  recovery code on paper, invites and roles. See `doc/identity.md`.
- The Asch Network: profiles, rooms, research records, objections, reviews, a
  feed and a library. See `doc/network.md`.
- College reviews: people from up to 14 colleges check your work, the judges
  answer every objection, and you decide. See `doc/network.md`.
- Notifications when a task needs your decision, and for news from the
  network. Turn them on with **Notify me**. They don't say how the judges voted.
- You say what you think of a result before you see the votes. What you said goes
  in the audit log, and so does looking at the votes first.
- Phone app: scan a code to connect (**Connect phone** on the Overview),
  notifications, your network profile and a settings page.
- A **More** menu on small screens, with the pages that didn't fit.
- New logo: the shield with the blue feather, and the gold crest.
- The crest shows the judge panel: one feather per judge. Silver means yes, a
  blue tip means it needs changes, blue means no. The heart turns gold when the
  panel is done.
- `python run.py --anywhere`: an encrypted address for your own devices, through
  Tailscale. `python run.py --login` turns login on and makes a key.
- The Judge panel page shows votes live.
- Pick your colours: white, cream, navy or black, or the same as your device. In
  the browser, the desktop app and the phone app.
- The Overview page shows your real tasks.
- You can reject a result too, not only accept it.
- The desktop app remembers its server and window, and waits for the server if
  it isn't running.
- The phone app is rewritten and asks for your server's address.
- `python run.py` starts the API, dashboard and worker with one command.
- `tests/fake_ollama.py`, so you can try everything without a model.
- Tests that run the whole pipeline and the API.
- A test of whether one judge with another model catches more mistakes. It didn't,
  see `evaluation/odd_judge_results/`.

- Pick a different model for each judge in **Settings > Judges**. Every vote
  shows its model, and you get a warning when all judges use the same one. See
  `doc/judge-panel.md`.
- AI reviewers in the colleges, with `qwen3.5:9b` or `llama3.1:8b`.

### Changed
- Removed sign-in through Supabase, Google, GitHub, email and SMS. If you used it,
  invite those people again under Account.
- With login off, `run.py --host 0.0.0.0` doesn't make everyone on your wifi an admin
  any more. Other devices have to knock: they show a number, and you type it on
  your computer. `--without-login` turns that off. Scripts on your own computer
  also need a token then.
- GitHub builds the Android app by itself, without an Expo account.
- You can look at the votes while the judges are still voting, with **Show me the
  votes first**.
- `.env.example` had the Docker address for Ollama in it, so a copy of it couldn't
  find the model on your own computer.
- The phone app only uses plain http on your own network, and checks that it's
  your server before it sends your login.
- Judges solve the task themselves before they see the result, then vote. It's
  slower, because every judge needs two model calls now.
- Withdrawn records show the date, and every wax seal has its meaning under it.
- Aetherion is called Asch now, and the Supreme Council is the judge panel. Your
  old `AETHERION_` settings, saved rules and chats still work.

### Fixed
- A result that needs changes says so, not `REVISION_REQUIRED`.
- Everyone can start tasks again when login is on, not only admins.
- Only admins can run tasks in every workspace. Other people need access, see
  `doc/security.md`.
- A fake http page can't change things on a server that uses https.
- You get a notification for every task that needs you, not only the newest six.
- People who signed in with a provider that gave no email all shared one
  account. Now everyone gets their own.
- Other websites open in your browser can no longer read the live votes or
  change anything (they could when login was off).
- Queued tasks follow the rules and agents you picked. They used to ignore them.
- Test mode was on in the committed `.env`, so answers were always fake.
- All 74 agents are registered now. The list used to be empty.
- Pipeline, lab and invention tasks finish instead of getting stuck.
- The sandbox starts with normal Docker, gVisor is optional.
- Memory works on a fresh install (`tokenizers` 1.x breaks ChromaDB).
- Too many requests gives a 429 instead of a 500.
- Clear errors when Ollama or Redis isn't running.

### Changed
- The Override page is now part of each task, and Agents and Catalog are one page.
- The dashboard no longer asks an outside site where you are.
- `node_modules`, builds, logs, databases and `.env` are no longer in git.
- The dashboard is built by `run.py` or Docker.
- Interrupted tasks start over instead of trying to resume.

## v3.4.0 (April 2026) – The Production‑Hardened Institution

### Added
- **Agent Microservices** – All 70+ agents can run as independent containers.
- **Constitution Editor** – GUI for customising judge prompts and thresholds.
- **Full Observability Stack** – Prometheus, Loki, Grafana, Alertmanager.
- **Tamper‑Proof Audit Logging** – Cryptographically chained and signed.
- **gVisor Sandbox** – Hardened container runtime with seccomp and egress controls.
- **GDPR/CCPA Compliance** – Export, deletion, and consent endpoints.
- **Kubernetes Deployment** – Manifest with liveness/readiness probes.
- **React Dashboard** – Full web UI with task manager, agent catalog, Council monitor.
- **Celery + Redis Task Queue** – Distributed task execution with graceful shutdown.
- **Agent Response Caching** – Redis‑backed cache for repeated agent calls.
- **Rate Limiting & Idempotency** – Production API safeguards.
- **Workspace Manager** – Multi‑tenant isolation for team deployments.

### Changed
- Council voting now supports weighted judge reputations.
- Verdict thresholds are configurable per workspace.
- Pre‑council pipeline refactored for reliability.
- Security defaults intentionally permissive for local use; hardened for production.

### Fixed
- Six critical Council bugs (mock responses, greedy regex, serialisation issues).
- Indentation and import errors in `all_colleges.py` and `meta_orchestrator.py`.
- Pipeline state transition bug (CURATING → DEVELOPING).
- Email attachment encoding and SMTP password handling.
- ChromaDB `$exists` compatibility across versions.

---

## v3.3.0 (March 2026) – Governance & Observability Foundation

### Added
- **Weighted Voting** with reputation feedback.
- **Constitution Storage** per workspace.
- **Agent Catalog API** – Enable/disable agents per workspace.
- **Task Progress Tracking** with real‑time state and estimated time remaining.
- **Loki + Grafana** integration for centralised logging.
- **Alerting Rules** for budget, failures, and resources.
- **Health Probes** for Kubernetes.

### Changed
- Metabase replaced with Grafana.
- `StrictLLMWrapper` uses Ollama tool‑calling for reliable JSON output.

---

## v3.2.0 (February 2026) – Autonomous Operation

### Added
- **Autonomous Mode** (`--autonomous`) with daily literature reviews.
- **Experiment Mode** (`--mode lab`) – hypothesis → data gathering → analysis → Council.
- **ArXivAgent** – Live academic literature search.
- **ExternalToolAgent** – Weather and stock API integration.
- **PythonDataAnalystAgent** – Sandboxed Python execution for data analysis.
- **HypothesisTesterAgent** – Statistical hypothesis evaluation.

---

## v3.1.0 (January 2026) – Governance Hardening

### Added
- **Human Override API** with tamper‑proof logging.
- **Agent Call Budget Enforcement**.
- **State Machine Loop Force‑Forward**.
- **Secure Sandbox** with seccomp and user namespaces.
- **Secrets Manager** for encrypted `.env` values.

### Fixed
- Numerous syntax and import errors from initial release.
- State machine transition validation strengthened.

---

## v3.0.0 (December 2025) – Initial Public Release

### Added
- 67+ domain‑expert agents across 11 colleges.
- 7‑judge Supreme Council with absolute Security veto.
- Pipeline: Goal → Research → Code → Test → Council.
- Web dashboard, voice, vision, email, and cron interfaces.
- Self‑improvement framework (audit → propose → human approve).

