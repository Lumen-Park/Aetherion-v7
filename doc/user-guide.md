# User Guide

How to install and start Aetherion is in the [README](../README.md).

## Dashboard

- **AI Workspace** - chat with one agent, a team, or the council.
- **Launch task** - run a full pipeline, experiment or invention (needs Redis).
- **Agents** - search all 74 agents.
- **Council** - how the judges have been voting.
- **Constitution** - change judge prompts and thresholds, and preview them.
- **Override** - admins can accept a task the council rejected.

With login off, click "Continue on this computer". With login on, use an API
key or one of the providers you configured.

## Terminal

| Mode | Command |
|---|---|
| Chat | `python main.py --mode chat` |
| Pipeline | `python main.py --mode pipeline "Write a prime checker"` |
| Lab | `python main.py --mode lab "Does sunlight affect growth?"` |
| Invention | `python main.py --mode invent "Self-healing concrete"` |
| Mission | `python main.py --mode mission` |
| Autonomous | `python main.py --autonomous` |
| Override | `python main.py --override TASK_ID your-name "reason"` |
