# User Guide

How to install and start Aetherion is in the [README](../README.md).

## Dashboard

- **Overview** - what's waiting for you, the last tasks and the last council.
- **Chat** - chat with one agent, a team, or the council.
- **Tasks** - start a task, follow it, then accept or reject the result (needs
  Redis).
- **Council** - the votes, live while the judges vote.
- **Agents** - search all 74 agents and switch them on or off.
- **Rules** - change the judges, their prompts and the score a result needs.

New tasks follow the Agents and Rules pages. Tasks that are already running
keep the old settings.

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

## Desktop and phone

How to start them is in the [README](../README.md). The desktop app shows the
same pages. The phone app has Overview, Tasks, Council and Agents.
