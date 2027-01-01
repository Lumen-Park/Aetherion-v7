# The Asch Network

Small groups do research together, and every disagreement stays on the record.
The feather in the logo is the person who disagrees.

## What works now

**Rooms.** Solo, duo or squad (up to 5), invitation only (up to 50) and public.
If a room has a question, you answer it before you see the other answers. You
can also choose to just read, but then your answer shows that you read first.
If you change your mind, both answers stay visible.

**Records.** A record is a finding, paper, dataset, method, thesis or debate. It
keeps its authors, evidence and every version. It's only published when every
author agrees, and it can't go back to private after that. Outsiders don't see
versions from before it was published, but they do see objections from then.

**Status.** Asch works it out from what happened:

| Status | When |
|---|---|
| Shared | published, nobody checked it |
| Reviewed | two people who aren't authors and weren't in the room reviewed it |
| Reproduced | someone else got the same result and linked their data or code |
| Disputed | a person's objection is open, or accepted but not fixed yet |
| Corrected | a new version came after an accepted objection |
| Withdrawn | the authors took it back, with a public reason |

Reviews and attempts only count for the newest version. Reviewed and reproduced
records get a green wax seal, withdrawn ones a broken black one.

**Objections.** An author can only accept one ("upheld"). Only the person who
raised it can say it's answered. Nobody can delete one.

**College reviews.** People from different fields check your work. See below.

**The judges.** Authors can ask the seven judges to read a draft. Their comments
are marked as AI. A rejection becomes an objection, but it can't change the
status. They read each version once, so you can't ask until they say yes.
They can all be wrong together, see `evaluation/odd_judge_results/`.

**People.** Profiles where you can hide each field, a directory, following, a
feed, notices and a library. A profile shows counts like "12 objections, 9
upheld" and medals. There is no points total and no leaderboard, because those
reward posting a lot.

**Leaving.** You can download everything you made. If you leave, your name and
profile go away, and your public work stays under "Former member".

## College reviews

Open **Network > College reviews**, or press **Ask the colleges** under a
document in the chat.

1. **Checks.** You pick 1 to 14 colleges. Asch suggests the ones that fit and
   people who know the field. Three people per college check the work alone. They
   see each other's answers when all three are done.
2. **President.** One person sums up what they agree and disagree on.
3. **Clerk.** Asch puts the work, the checks and the summary into one text, so
   every judge reads the same. It keeps a log where each line has a hash of the
   line before, so you notice if someone changes one.
4. **Judges.** The seven judges answer every objection, then they vote.
5. **Owner.** You accept it, ask for changes or reject it, and say why.

Everyone gets a notice when it's their turn, and only sees buttons for their own
step. You can do your step in the browser, the desktop app or the phone app. New
reviews start in the browser or the desktop app.

- An objection doesn't block anything, but nobody can take it out. You can't
  decide before all seven judges answered it.
- Everyone gets only one place per review, so nobody counts twice.
- You can't check your own work. The president can't be a reviewer.
- If someone doesn't answer, you can replace them or go on without them. Then
  everyone sees that the check is missing.
- What the agents wrote comes straight from your chat. Nobody types it in. The
  judges get the first 1,500 characters of each.
- An AI can take one place per college, but only with a model that passed
  `evaluation/odd_judge.py solo`. Those are `qwen3.5:9b` and `llama3.1:8b`, the
  list is in `core/judge_models.py`. If you have both, it uses `qwen3.5:9b`,
  because `llama3.1:8b` also objected to 24 of 50 right answers. It's always
  marked as AI.
- The judges are small models. They forget parts of long texts, so keep it short
  if you can.

## Invite people

Everyone needs their own key. With login off, everyone is the same person.

```bash
python scripts/generate_api_key.py           # for you, an admin
python scripts/generate_api_key.py viewer    # one for each person you invite
```

Put them all in `.env`:

```
ASCH_REQUIRE_AUTH=true
ASCH_JWT_SECRET=32 or more random characters
ASCH_API_KEYS=your-key:admin,their-key:viewer
```

Restart with `python run.py --host 0.0.0.0`. Viewers can use the network but
can't start tasks. A key *is* the account: if you replace someone's key, they
start with an empty profile. Use https if it's reachable from the internet.

Whoever runs the server can read its database, `data/network.sqlite3`, also the
private rooms. Keep patient data out.

## Planned, not built

- Two servers that share a room, so it's really federated
- Checked identities, and sign-in with ORCID or a university
- University and partnership rooms
- Membership levels, moderators, appeals and a council
- Simulation labs
- Getting your account back after you lose your key
- The network in the phone app
