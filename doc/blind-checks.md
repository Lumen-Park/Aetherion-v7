# Blind checks

Ten labs say the same. Did they check it ten times, or copy the same mistake? A
blind check answers that.

1. One group makes a claim and says how to test it.
2. Every group tests it with its own data. The data stays with them.
3. Every group **locks** its answer. Nobody sees another answer, and nobody can
   change their own.
4. When all are locked, they **open together**.
5. Asch counts how many independent checks the result is worth, and says why.

## Try it with two student groups

Each group needs Asch on a computer. You don't need the same wifi.

1. Both: run `python run.py`, open it, and go to **Network > Blind
   checks**. Give your group a name.
2. Send each other your **card**, by mail or chat, and add the other one. Then
   call each other and read the short code next to the name. If it's different,
   someone changed the card. If your server has an address, it's in the card, so
   don't post that card in public.
3. One group presses **Make a claim**.
4. Press **Save the file for them** and send it. The other group presses **Open
   their file**. Do this again after every step.
5. Both test, and press **Lock our answer**. Don't talk about your results until
   then. That's the whole point.
6. Send the files once more in both directions. Now you both see everything.

If one server has an address the other can reach (see
[away-from-home.md](away-from-home.md)), they do steps 4 and 6 by themselves while
the page is open. One address is enough.

No claim yet, or no other group? [The first blind check](first-blind-check.md) is
ready to use, and it's open for anyone. One person is enough for a group.

## What counts as independent

Two checks that share something can share its mistakes too. Asch compares what the
groups wrote down:

| They share | Dependence |
|---|---|
| the same data | 0.9 |
| a person | 0.5 |
| analysis code | 0.3 |
| an AI model | 0.3 |
| who paid | 0.1 |

With more than one, they add up as `1 - (1 - a)(1 - b)...`. For `k` checks with an
average dependence of `r` between two of them, the count is `k / (1 + (k - 1) r)`.
That's the "effective number" from survey statistics (Kish). Ten groups with one
dataset count as 1.1, ten with nothing in common as 10.

**The numbers in the table are our choice.** Nobody measured them for research
groups. That's why Asch always shows what was shared and not only the count. If you
have better numbers, or data to find them, please open an issue.

## What it proves, and what not

It proves:
- who made the claim and who answered, by their keys,
- that nobody changed the claim or an answer,
- that every answer was fixed before its group could read another one **in Asch**.

It doesn't prove:
- that an answer is true, or that they did the work,
- that they didn't talk to each other somewhere else,
- that they wrote down everything they share,
- when it happened. The times come from each group's own computer.

So be open: if you find something you share, press **We share something**. It lowers
the count, and makes the rest worth more.

Cheating that Asch notices: opening something else than you locked, locking two
answers, copying another group's lock, answering after the check was closed. Such an
answer stays visible, but it doesn't count. A group can also refuse to open. Then
everyone sees that.

## Who sees what

- Only the groups in a check get it, and never an answer that isn't open yet.
- An open answer has the names you wrote down. Ask people before you write them.
- For a data file, Asch only notes its fingerprint (SHA-256). For small, easy to
  guess files someone could try out what's in it, so leave it out if that's a
  problem.
- No group owns the network. Every group has everything about its own checks on its
  own server, and can leave with it.

## Check a proof yourself

**Save the proof** gives you one file with everything in it. Anyone can check it,
without an account, a server or the internet:

```bash
python scripts/verify_blind_check.py blind-check.json
```

## For developers

The rules are in `network/blind.py`, without a database or a server, so you can
read them in one go. `network/blind_store.py` is this server's side and
`api/routers/blind.py` the API. Everything a group does is an event with its key, a
SHA-256 of its content, and an Ed25519 signature:

`claim` -> `lock` (only a hash of the answer, a random number, the claim and the
group) -> `open` -> `share`. The group that made the claim can `close` a check when
someone never answers.

A server opens its answer only when it has everyone's lock itself. The order of the
events doesn't matter, so every group comes to the same result.

Every server has its own key in `data/blind.sqlite3`. Back it up: without it you're
a new group.

## Planned

- More ways to find what groups share, without trusting what they write.
- A public list of finished checks, kept by all groups together.
- Learn the numbers in the table from real checks.
