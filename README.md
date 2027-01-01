<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="doc/images/brand/asch-title-dark.svg">
    <img src="doc/images/brand/asch-title-light.svg" width="440" alt="Asch by Lumenpark">
  </picture>
</h1>

<p align="center">
  <b>Built to disagree before it answers.</b><br>
  <i>Consensvs non veritas</i>: consensus is not truth.
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="doc/images/brand/asch-banner-dark.png">
    <img src="doc/images/brand/asch-banner-light.png" width="760" alt="Asch crest with the motto Consensvs non veritas">
  </picture>
</p>

<p align="center">
  <a href="https://github.com/Lumen-Park/Asch/actions/workflows/main.yml"><img src="https://github.com/Lumen-Park/Asch/actions/workflows/main.yml/badge.svg?branch=main" alt="CI status"></a>
  <a href="https://www.python.org"><img src="https://img.shields.io/badge/Python-3.10%2B-143368" alt="Python 3.10 or newer"></a>
  <a href="https://nodejs.org"><img src="https://img.shields.io/badge/Node.js-22%2B-143368" alt="Node.js 22 or newer"></a>
  <a href="https://ollama.com"><img src="https://img.shields.io/badge/runs_locally-Ollama-143368" alt="Runs locally with Ollama"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-academic%2C_non--commercial-A87A30" alt="License: academic, non-commercial"></a>
</p>

A bunch of AI agents that work together on your own computer, using
[Ollama](https://ollama.com). You give it a goal, it picks some of its 74
"specialist" agents, they research it and write code, and then a judge panel of
7 judges votes on the result. You always get the last word.

The agents are all the same local model with different prompts, so don't treat
the answers as expert advice. Check them yourself.

![The judge panel votes on a task](doc/images/task.png)

## Why it's called Asch

Solomon Asch was a psychologist who showed how often people will go along with
a group that is plainly wrong. AI models can do that too: when they all agree,
it looks like proof, but it isn't.

So Asch is built around the one that says no. In the emblem, six feathers are
silver and one is blue. The blue one is the judge, or the person, who objects.

> Truth does not depend on our agreement. Finding it depends on our willingness
> to disagree.

## Quick start

You need Python 3.10+, [Node.js](https://nodejs.org) 22+ and
[Ollama](https://ollama.com/download).

```bash
git clone https://github.com/Lumen-Park/Asch.git
cd Asch

python -m venv .venv
source .venv/bin/activate      # Windows: .venv\Scripts\activate
pip install -r requirements.txt

ollama pull llama3
python run.py
```

Then open http://127.0.0.1:8000 and click **Continue on this computer**.

The first start builds the dashboard, so give it a minute. After you change
something in `dashboard/`, use `python run.py --build`.

**Redis** is needed for the Tasks page and the live votes. If it's running,
`run.py` starts a worker for you. Easiest way to get it:

```bash
docker run -d -p 6379:6379 redis:alpine
```

**Docker** is used to run the code the agents write, in a container without
internet. No Docker? Then the code only gets a syntax check, it is never run
directly on your machine.

## Pick your model

`llama3` is only the default. Asch works with the open models in the
[Ollama library](https://ollama.com/library), so use the biggest one your
computer can handle. For example:

| Your computer | Try | Download |
|---|---|---|
| Normal laptop, 8 GB | `qwen3.5:4b` or `nemotron-3-nano:4b` | about 3-4 GB |
| Good laptop, 16 GB | `gemma4:12b` | about 8 GB |
| Strong graphics card, 32 GB | `nemotron-3-nano:30b` | about 24 GB |
| AI workstation, 128 GB | `nemotron-3-super` | about 87 GB |

```bash
ollama pull gemma4:12b
```

Then set `OLLAMA_MODEL=gemma4:12b` in your `.env` and restart.

These are examples to start with (January 2027), not models we have tested as
judges. A bigger model isn't always a better judge, and if all seven judges use
the same one they can share its mistakes. An admin can give each judge a
different model in the chat under **Settings > Judges**.

## Or use Docker for everything

```bash
cp .env.example .env
docker compose up --build
docker compose exec ollama ollama pull llama3
```

| What | Where |
|---|---|
| Dashboard + API | http://localhost:8000 |
| API docs | http://localhost:8000/docs |
| Grafana | http://localhost:3001 |

Inside Docker the agents' code only gets the syntax check, because the
containers can't start other containers.

## Desktop app

It's the same dashboard in its own window. Start the server first
(`python run.py`), then:

```bash
cd asch-desktop
npm install
npm start
```

`npm run build` makes an installer. If the server runs on another computer, use
**File > Change server** (press Alt to see the menu).

## You say what you think first

When a task is done you read the result and say what you think: it looks right,
I see a problem, or I'm not sure. Only then you see how the judges voted, and you
accept or reject it. People follow a group easily, that's what Solomon Asch
showed, so your own view comes first. You can look at the votes first if you
want, but the audit log says so.

## Blind checks between groups

Two groups, each with their own Asch server, test the same claim. Both lock their
answer before they see the other one, then both open together. Asch counts how
many **independent** checks the result is really worth: two groups with the same
data count as about one.

Nobody is in the middle. Every step is signed, so the servers can talk to each
other or you send a file, and anyone can check the proof with
`python scripts/verify_blind_check.py file.json`. Your data never leaves your
computer. How to start: [doc/blind-checks.md](doc/blind-checks.md).

**We're looking for the other group.** The [first blind check](doc/first-blind-check.md)
needs two people who don't know each other, two cups and an afternoon.

## Phone app

![Overview, a task and its votes on a phone](doc/images/phone.png)

```bash
python run.py --host 0.0.0.0     # at home, or --anywhere with Tailscale

cd asch-mobile
npm install
npx expo start
```

Scan the code in the terminal with [Expo Go](https://expo.dev/go). Then press
**Connect phone** on the Overview page of the dashboard and scan that code in
the app. No camera? Type the address and knock: the phone shows a number, and
you type it on your computer to let it in.

You don't have to build it: the newest APK is under **Artifacts** in the last
[Build Android APK](../../actions/workflows/release-android.yml) run.

`--anywhere` needs the free [Tailscale](https://tailscale.com/download) app on
your computer and your phone, with the same account. Only your own devices can
open the address. Without it, `python run.py --host 0.0.0.0` works on your own
wifi, but that connection isn't encrypted. More in
[doc/away-from-home.md](doc/away-from-home.md).

The app can tell you when a task needs you (Settings > Notifications). It asks
your own server about every 15 minutes, so nothing goes through another company.
This needs the installed app, it doesn't work in Expo Go.

## The Asch Network

![A reviewed research record with an open objection](doc/images/network.png)

A place to do research with other people. Open a room with a question, and
everyone answers it **before** they see what the others said. Then you write a
draft together, the seven judges question it, and you publish it. Anyone can
object. An objection can be answered, but nobody can delete it.

> Your institutional affiliation may establish your credentials, but the quality
> of your evidence should establish the strength of your research.

You can also send your work through the colleges: three people from each field
check it alone, the judges have to answer every objection, and you decide.

It works for people who log in to the same server. Servers that talk to each
other, university logins and checked profiles are planned, not built. How it
works and how to invite people: [doc/network.md](doc/network.md).

## Using the terminal

```bash
python main.py --check                                   # is everything ok?
python main.py --mode chat
python main.py --mode pipeline "Write a prime checker"
python main.py --mode lab "Does sunlight affect plant growth?"
python main.py --mode invent "Self-healing concrete"
python main.py --help                                    # all the rest
```

Lab mode uses made-up data to show how the steps work. It's a demo, not a real
experiment.

## Settings

Copy `.env.example` to `.env` and change what you need. The main ones:

| Setting | Default | What it does |
|---|---|---|
| `OLLAMA_MODEL` | `llama3` | which model to use, see [Pick your model](#pick-your-model) |
| `OLLAMA_HOST` | `http://localhost:11434` | where Ollama runs |
| `ASCH_REQUIRE_AUTH` | `false` | turn login on, `python run.py --login` does it for you |
| `ASCH_PUBLIC_URL` | | the https address of your server, if it has one |
| `ASCH_TEST_MODE` | `false` | `true` gives fake answers, keep it off |

**Careful:** with login off, everyone who can reach the port is an admin.
That's fine on your own computer. Start it with `run.py` and other devices have to
knock first, then each one gets its own key. No outside service and no passwords,
see [doc/identity.md](doc/identity.md). Never commit your `.env`.

## How a task goes

```
goal -> pick agents -> research -> write code -> review -> test
     -> clean up -> fact check -> panel vote -> you decide
```

The Security judge can block a result on its own. An admin can still override
that, and the override gets logged.

## Folders

| Folder | What's in it |
|---|---|
| `agents/` | the agents, the judge panel, and the orchestrator that runs them |
| `core/` | talking to Ollama, memory, login, task states |
| `api/` | FastAPI backend and the Celery worker |
| `dashboard/` | React website |
| `institution/` | the agent catalog |
| `network/` | people, rooms, research records and college reviews |
| `utils/` | Docker sandbox, logs, secrets |
| `tests/` | tests |
| `doc/` | more docs |
| `asch-desktop/` | desktop app (Electron) |
| `asch-mobile/` | phone app (Expo) |

## Tests

```bash
pip install -r requirements-dev.txt
pytest -n auto -m "not integration"     # fast, needs nothing else
pytest -m integration                   # needs Docker

cd dashboard && npm ci && npm test      # same for the desktop and phone app
```

No model on your computer? Run `python tests/fake_ollama.py` in one terminal
and `python run.py` in another, and you can click through the whole thing with
canned answers.

## Not finished yet

- All agents use one model. Only the judges can have different ones.
- Only Ollama works for now. Other ways to run models (vLLM, LM Studio, a
  university's own server) are planned.
- The network runs on one server. See the "planned" list in
  [doc/network.md](doc/network.md).
- Chat, changing the rules and most of the network only work on the website and in
  the desktop app. The phone app has the college reviews.
- Task history is kept for 7 days.
- A task that gets interrupted starts over, it can't continue halfway.

## Something broken?

| Problem | Fix |
|---|---|
| "Ollama is not running" | `ollama serve` |
| model not found | `ollama pull llama3` |
| The Tasks page says Redis is missing | start Redis, then restart `run.py` |
| "dashboard isn't built" page | install Node.js, then `python run.py --build` |
| every answer starts with `[MOCK]` | set `ASCH_TEST_MODE=false` in `.env` |

## More docs

[API](API_REFERENCE.md) · [User guide](doc/user-guide.md) ·
[Deployment](doc/deployment.md) · [Judge panel reviews](JUDGE_PANEL_REVIEW.md) ·
[Live workspace](LIVE_WORKSPACE.md) · [Security](SECURITY.md) ·
[Network](doc/network.md) · [Pictures](doc/brand.md) ·
[Changelog](doc/changelog.md)

## License

Asch Academic Evaluation License v1.0: free for personal, non-commercial
study and research, no commercial use. Read [LICENSE](LICENSE) for the real
rules.

---

**LVMENPARK · FECIT** (Lumenpark made it)
