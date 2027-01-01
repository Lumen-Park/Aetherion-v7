# User Guide

How to install and start Asch is in the [README](../README.md).

## Dashboard

- **Overview** - what's waiting for you, the last tasks and the last vote.
- **Chat** - chat with one agent, a team, or the judge panel.
- **Network** - rooms, research records, college reviews and people. See
  [network.md](network.md).
- **Tasks** - start a task, read the result, say what you think, see the votes,
  then accept or reject it (needs Redis).
- **Judge panel** - the votes, live while the judges vote.
- **Agents** - search all 74 agents and switch them on or off.
- **Rules** - change the judges, their prompts and the score a result needs. Each
  judge's model is in the chat under **Settings > Judges**.

Click **Notify me** on the Overview to get a notification when a task needs your
decision, or when something happens in the network. It works while Asch is open
in a tab or in the desktop app, and only when you're looking at something else.
Browsers only allow it on https or localhost. In the phone app it's under
Settings, and the phone looks about every 15 minutes. The notification never says
how the judges voted, because you say what you think first.

Pick your **colours** at the bottom of the menu: white, cream, navy, black, or
the same as your device. On a small screen it's under **More**, and in Chat it's under Settings.

New tasks follow the Agents and Rules pages. Tasks that are already running
keep the old settings.

On the computer Asch runs on, click "Continue on this computer". Another device
knocks: type the number it shows, in the window that pops up. With login on, your
device signs you in with its own key. **Account** has your devices, your recovery code and,
for admins, the people you invited. See [identity.md](identity.md).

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
same pages. The phone app has Overview, Tasks, Reviews, Judges and Agents. Its
settings are behind the gear on the Overview. To connect it, press **Connect
phone** on the Overview of the dashboard and scan the code.
