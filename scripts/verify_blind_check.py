#!/usr/bin/env python3
"""
Check the proof of a blind check yourself. You don't need an account, a server or
the internet, and you don't have to trust the people who sent it.

    python scripts/verify_blind_check.py blind-check.json
"""

import json
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from network import blind  # noqa: E402


def show(text=""):
    """The file is from a stranger. Hidden characters in it could change what
    you see in the terminal, so they're replaced."""
    print("".join(c if c.isprintable() else "?" for c in str(text)))


def day(at):
    return time.strftime("%Y-%m-%d %H:%M UTC", time.gmtime(at))


def main(path):
    with open(path, encoding="utf-8") as file:
        try:
            events = blind.read_bundle(json.load(file))
        except ValueError as error:
            sys.exit(f"❌ Don't trust this file. {error}")
    claims = [e for e in events if e["type"] == "claim"]
    if len(claims) != 1:
        sys.exit("❌ A file has to be about one claim.")
    claim = claims[0]
    state = blind.replay(claim, events)
    names = {g["key"]: g["name"] for g in state["groups"]}
    show(f"✅ All {len(events)} signatures are real.")
    show()
    show(f"Claim: {claim['body']['claim']}")
    show(f"Made by {claim['name']} on {day(claim['at'])}")
    show()
    for group in state["groups"]:
        show(f"{group['name']}  (key {blind.fingerprint(group['key'])})")
        if group["problem"]:
            show(f"   ⚠️  {group['problem']} It doesn't count.")
        elif group["answer"]:
            show(f"   {blind.WORDS[group['answer']['result']]}")
            show(
                f"   the same answer as it locked on {day(group['locked_at'])}"
            )
            show(f"   data: {group['answer']['data']}")
        elif group["locked"]:
            show("   locked an answer, but hasn't opened it")
        else:
            show("   hasn't answered")
    if not state["ready"]:
        show()
        show("Not everyone has locked an answer yet.")
        return
    found = blind.outcome(state)
    show()
    for link in found["links"]:
        both = " and ".join(names[key] for key in link["groups"])
        for what, about in link["shared"].items():
            show(f"{both} share {what}: {about}")
    for result in found["results"]:
        count = len(result["groups"])
        show(
            f"{count} {'group says' if count == 1 else 'groups say'} "
            f"{blind.WORDS[result['result']]}. That counts as "
            f"{result['independent']} independent "
            f"{'check' if result['independent'] == 1 else 'checks'}."
        )
    print(
        "\nThis shows who said what, and that nobody changed an answer after"
        "\nlocking it. It can't show that what they wrote is true, or that they"
        "\ntold you everything they share."
    )


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
