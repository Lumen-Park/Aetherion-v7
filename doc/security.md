# Security Architecture

Asch was designed with defence‑in‑depth principles from the ground up.
Every layer — sandbox, network, authentication, secrets, and audit — is hardened
for production self‑hosted deployments.

## Sandbox Execution

All AI‑generated code runs inside a gVisor (`runsc`) container by default.
The sandbox enforces:

- `--network none` (or controlled egress via Squid proxy)
- `--memory 256m`, `--cpus 0.5`, `--pids‑limit 50`
- Read‑only root filesystem with `tmpfs` for `/tmp`
- `--security-opt no-new-privileges:true`, `--cap-drop=ALL`
- Docker's default seccomp profile
- User namespace remapping (`--userns=host`)

Before any code reaches the container, a static analyser blocks patterns such as
`os.system`, `eval`, `exec`, `subprocess`, `socket`, and `requests`.

## Network Egress Control

When network access is required (e.g., for agents that call external APIs),
a dedicated **Squid proxy** sidecar enforces domain and CIDR allow‑lists.
Three modes are available:

| Mode | Description |
|------|-------------|
| `none` | Complete isolation (default) |
| `allow_list` | Only approved domains / CIDRs |
| `host` | Full host network (insecure – for trusted code only) |

## Authentication & Authorization

There are three parts:

1. **Device keys** – every device signs in with a secret key that never leaves
   it. No outside service and no passwords, see [identity.md](identity.md).
2. **Access keys** – hashed and stored in memory; configured via environment.
3. **Login tokens** – what you get after signing in, for a day. For a device they
   stop working as soon as you remove it.

Three role levels are enforced:

| Role | Permissions |
|------|-------------|
| `admin` | Full access, including human override |
| `operator` | Can run pipelines, lab experiments, view agents |
| `viewer` | Read‑only access |

When `ASCH_REQUIRE_AUTH=false` (default for local use), the API is open.
Other devices have to knock (`run.py` takes care of that), or turn login on for
everyone with `python run.py --login`.

Each workspace has its own rules and agents. Admins can run tasks in all of
them, everyone else only in `default` and `personal` (the apps use that one). To give an API key more workspaces, add
them at the end: `ASCH_API_KEYS=my-key:operator:lab+art`. People you
invite can only use those two for now.

With login off, `run.py` only lets other devices in after you typed the number they
show, see [identity.md](identity.md#knock). For an
encrypted address see [away-from-home.md](away-from-home.md).

If you put Asch behind a proxy with https, the proxy has to send
`X-Forwarded-Proto: https` (most do). Asch uses it to block fake http pages with
your server's name.

## Tamper‑Proof Audit Logging

Every human override and judge panel verdict is recorded in a cryptographically
chained append‑only log (`audit/audit.log`). Each entry contains:

- The SHA‑256 hash of the previous entry
- An optional RSA digital signature (if a private key is provided)
- Full event metadata (operator, task ID, reason, timestamp)

An external party can verify the log’s integrity using the public key and the
`verify()` method in `utils/tamper_log.py`.

## Secret Management

Sensitive values (SMTP passwords, API keys) can be stored encrypted in `.env`.
The `SecretsManager` uses Fernet symmetric encryption with a key derived from a
master password via PBKDF2 (`ASCH_MASTER_KEY`). Encrypted values have the
format `ENC[base64‑encoded‑ciphertext]`.

## Rate Limiting

A FastAPI middleware applies a per‑IP rate limit (default 30 requests/minute).
Exceeding the limit returns HTTP 429. The limit is configurable via
`RATE_LIMIT_REQUESTS_PER_MINUTE`.

## Health Probes

The API exposes two endpoints for orchestration:

- `/health/live` – returns 200 if the process is alive.
- `/health/ready` – checks Ollama and ChromaDB connectivity; returns 503 if either is down.

These probes are used by the Kubernetes deployment manifest and Docker Compose
health checks.

## Reporting Vulnerabilities

Please see [SECURITY.md](../SECURITY.md) for instructions on responsible
disclosure.
