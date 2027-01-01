"""Blind checks between servers, and groups that try to cheat."""

import copy
import json
import subprocess
import sys

import pytest
from cryptography.hazmat.primitives.asymmetric.ed25519 import (
    Ed25519PrivateKey,
)

from core.identity import encode
from network import blind, blind_store
from network.store import Problem


def answer(**changes):
    return {
        "result": "holds",
        "text": "We measured 40 plants for three weeks.",
        "data": "Our own basil",
        "people": ["Oliver"],
        **changes,
    }


class Server:
    """One Asch server with its own database."""

    def __init__(self, name, folder, monkeypatch):
        self.path = str(folder / f"{name}.sqlite3")
        self.patch = monkeypatch
        self.name = name
        self("rename", name)
        self.key = self("about_us")["key"]

    def __call__(self, action, *args):
        self.patch.setenv("ASCH_BLIND_DB", self.path)
        return getattr(blind_store, action)(*args)

    def card(self, address=""):
        return self("about_us", address)["card"]

    def secret(self):
        self.patch.setenv("ASCH_BLIND_DB", self.path)
        with blind_store.connect() as db:
            return blind_store._me(db)[0]

    def forge(self, kind, body, claim, at=1):
        """What a cheater could send: any event, signed with its real key."""
        return blind.make(self.secret(), self.name, kind, body, at, claim)


@pytest.fixture
def two(tmp_path, monkeypatch):
    a = Server("Oak", tmp_path, monkeypatch)
    b = Server("Elm", tmp_path, monkeypatch)
    a("add_group", b.card())
    b("add_group", a.card())
    return a, b


def start(a, *others):
    return a(
        "new_claim",
        "Light and basil",
        "Basil grows faster with 12 hours of light than with 6.",
        "20 plants each, three weeks, measure height every day.",
        [other.key for other in others],
    )


def send(source, target, claim):
    return target("take_file", source("proof", claim))


def group(server, claim, other):
    return next(
        g for g in server("one", claim)["groups"] if g["key"] == other.key
    )


def test_from_claim_to_count_with_files(two):
    a, b = two
    claim = start(a, b)
    send(a, b, claim)
    assert b("one", claim)["todo"]
    a("lock", claim, answer())
    send(a, b, claim)
    b("lock", claim, answer(result="fails", data="Elm seeds", people=["Emma"]))
    # b has both locks, so it opens. a doesn't know that yet
    assert b("one", claim)["ready"] and not a("one", claim)["ready"]
    send(b, a, claim)
    send(a, b, claim)
    for server in (a, b):
        found = server("one", claim)
        assert all(g["counts"] for g in found["groups"])
        assert found["outcome"]["independent"] == 2
        assert {r["result"] for r in found["outcome"]["results"]} == {
            "holds",
            "fails",
        }
    assert a("one", claim)["outcome"] == b("one", claim)["outcome"]


def test_nobody_sees_an_answer_too_early(two):
    a, b = two
    claim = start(a, b)
    a("lock", claim, answer(text="A very secret finding"))
    sent = json.dumps(a("proof", claim))
    assert "secret finding" not in sent and "Our own basil" not in sent
    send(a, b, claim)
    assert group(b, claim, a)["locked"]
    assert group(b, claim, a)["answer"] is None
    assert b("one", claim)["outcome"] is None


def test_an_answer_cannot_be_changed(two):
    a, b = two
    claim = start(a, b)
    a("lock", claim, answer())
    with pytest.raises(Problem, match="locked"):
        a("lock", claim, answer(result="fails"))


def lock_event(server, claim, result):
    found = blind.Answer(**answer(result=result)).model_dump()
    nonce = encode(b"n" * 32)
    seal = blind.seal(claim, server.key, found, nonce)
    lock = server.forge("lock", {"seal": seal}, claim)
    opened = server.forge("open", {"answer": found, "nonce": nonce}, claim)
    return lock, opened


def give(target, *events):
    return target("take_file", blind.bundle(list(events)))


def test_opening_something_else_is_caught(two):
    a, b = two
    claim = start(a, b)
    send(a, b, claim)
    b("lock", claim, answer())
    head = a("proof", claim)["events"]
    lock, _ = lock_event(a, claim, "holds")
    _, other = lock_event(a, claim, "fails")
    give(b, *head, lock, other)
    found = group(b, claim, a)
    assert not found["counts"] and "something else" in found["problem"]


def test_two_locks_do_not_count(two):
    a, b = two
    claim = start(a, b)
    send(a, b, claim)
    b("lock", claim, answer())
    first, opened = lock_event(a, claim, "holds")
    second, _ = lock_event(a, claim, "fails")
    give(b, *a("proof", claim)["events"], first, opened, second)
    found = group(b, claim, a)
    assert not found["counts"] and "two different" in found["problem"]


def test_closing_early_does_not_trick_us_into_opening(two):
    """a locks two answers in secret, closes, and waits for ours."""
    a, b = two
    claim = start(a, b)
    send(a, b, claim)
    b("lock", claim, answer(text="Our real finding"))
    ours = next(
        e["id"] for e in b("proof", claim)["events"] if e["type"] == "lock"
    )
    first, _ = lock_event(a, claim, "holds")
    second, _ = lock_event(a, claim, "fails")
    head = a("proof", claim)["events"]
    for locks in ([ours, first["id"]], [ours, first["id"], second["id"]]):
        give(b, *head, a.forge("close", {"locks": locks}, claim))
        assert not b("one", claim)["ready"]
        assert "Our real finding" not in json.dumps(b("proof", claim))


def test_copying_a_lock_does_not_work(tmp_path, monkeypatch):
    """c sends b's lock as its own and hopes to open b's answer later."""
    a, b, c = (Server(n, tmp_path, monkeypatch) for n in ("Oak", "Elm", "Ash"))
    for other in (b, c):
        a("add_group", other.card())
    claim = start(a, b, c)
    send(a, b, claim)
    b("lock", claim, answer())
    send(b, a, claim)
    seal = next(e for e in a("proof", claim)["events"] if e["type"] == "lock")[
        "body"
    ]["seal"]
    head = a("proof", claim)["events"]
    give(a, *head, c.forge("lock", {"seal": seal}, claim))
    a("lock", claim, answer())
    send(a, b, claim)
    send(b, a, claim)
    body = next(
        e
        for e in a("proof", claim)["events"]
        if e["type"] == "open" and e["from"] == b.key
    )["body"]
    give(a, *head, c.forge("open", body, claim))
    assert group(a, claim, b)["counts"]
    assert not group(a, claim, c)["counts"]


def test_someone_who_opens_early_stays_hidden(two):
    a, b = two
    claim = start(a, b)
    lock, opened = lock_event(a, claim, "holds")
    give(b, *a("proof", claim)["events"], lock, opened)
    assert group(b, claim, a)["answer"] is None
    assert "open" not in [e["type"] for e in b("proof", claim)["events"]]
    b("lock", claim, answer())
    assert group(b, claim, a)["answer"]


def test_changed_files_are_refused(two):
    a, b = two
    claim = start(a, b)
    a("lock", claim, answer())
    real = a("proof", claim)
    for change in (
        lambda d: d["events"][0]["body"].update(claim="Something else"),
        lambda d: d["events"][0].update(name="Someone else"),
        lambda d: d["events"][1]["body"].update(seal="0" * 64),
        lambda d: d["events"][1].update(at=5),
        lambda d: d["events"][1].update({"from": b.key}),
        lambda d: d["events"][0].update(extra=1),
        lambda d: d.update(events="no"),
        lambda d: d.update(asch="other"),
    ):
        data = copy.deepcopy(real)
        change(data)
        with pytest.raises(Problem):
            b("take_file", data)
    assert b("checks") == []


def test_outsiders_stay_out(two, tmp_path, monkeypatch):
    a, b = two
    claim = start(a, b)
    c = Server("Fir", tmp_path, monkeypatch)
    with pytest.raises(Problem, match="isn't in this check"):
        send(a, c, claim)
    lock, _ = lock_event(c, claim, "holds")
    give(b, *a("proof", claim)["events"], lock)
    assert c.key not in json.dumps(b("proof", claim))


def test_closing_without_a_group_that_never_answers(tmp_path, monkeypatch):
    a, b, c = (Server(n, tmp_path, monkeypatch) for n in ("Oak", "Elm", "Ash"))
    for other in (b, c):
        a("add_group", other.card())
    claim = start(a, b, c)
    a("lock", claim, answer())
    with pytest.raises(Problem, match="At least two"):
        a("close", claim)
    send(a, b, claim)
    with pytest.raises(Problem, match="Only the group"):
        b("close", claim)
    b("lock", claim, answer(data="Elm seeds", people=[]))
    send(b, a, claim)
    a("close", claim)
    send(a, b, claim)
    send(b, a, claim)
    found = a("one", claim)
    assert found["closed"] and found["outcome"]["independent"] == 2
    # c is too late
    send(a, c, claim)
    with pytest.raises(Problem, match="closed"):
        c("lock", claim, answer())
    late, opened = lock_event(c, claim, "holds")
    give(a, *a("proof", claim)["events"][:1], late, opened)
    assert not group(a, claim, c)["counts"]


def test_closing_twice_to_answer_last_does_not_work(tmp_path, monkeypatch):
    """a closes without its own answer, reads the others and closes again."""
    a, b, c = (Server(n, tmp_path, monkeypatch) for n in ("Oak", "Elm", "Ash"))
    for other in (b, c):
        a("add_group", other.card())
    claim = start(a, b, c)
    for other in (b, c):
        send(a, other, claim)
        other("lock", claim, answer())
        send(other, a, claim)
    locks = [
        e["id"] for e in a("proof", claim)["events"] if e["type"] == "lock"
    ]
    late, opened = lock_event(a, claim, "holds")
    head = a("proof", claim)["events"]
    first = a.forge("close", {"locks": locks}, claim)
    for at in range(8):  # one of them has the smaller id
        again = a.forge("close", {"locks": [*locks, late["id"]]}, claim, at)
        state = blind.replay(head[0], [*head, first, late, opened, again])
        assert state["two_closes"]
        assert not state["groups"][0]["counts"]
        assert not any(g["problem"] for g in state["groups"][1:])


def test_a_second_lock_does_not_stop_the_close(tmp_path, monkeypatch):
    a, b, c = (Server(n, tmp_path, monkeypatch) for n in ("Oak", "Elm", "Ash"))
    for other in (b, c):
        a("add_group", other.card())
    claim = start(a, b, c)
    a("lock", claim, answer())
    first, opened = lock_event(b, claim, "holds")
    again = b.forge("lock", first["body"], claim, at=2)  # the same answer
    other, _ = lock_event(b, claim, "fails")
    head = a("proof", claim)["events"]
    give(a, *head, first, again, other)
    a("close", claim)
    assert a("one", claim)["ready"]
    close = next(
        e for e in a("proof", claim)["events"] if e["type"] == "close"
    )
    # the same result, whatever came first
    for locks in ([first, again], [again, first]):
        state = blind.replay(head[0], [*head, *locks, opened, close])
        assert state["groups"][1]["counts"]
        assert state["groups"][1]["locked_at"] == 1
    state = blind.replay(head[0], [*head, first, other, opened, close])
    assert not state["groups"][1]["counts"]


def test_a_file_has_exactly_one_claim(two, tmp_path, monkeypatch):
    a, b = two
    c = Server("Fir", tmp_path, monkeypatch)
    a("add_group", c.card())
    ours, theirs = start(a, b), start(a, c)
    a("lock", ours, answer())
    claim, lock = a("proof", ours)["events"]
    not_ours = a("proof", theirs)["events"][0]
    for events in ([not_ours, claim], [lock]):
        with pytest.raises(Problem, match="one claim"):
            give(b, *events)
    assert b("checks") == []


# --- independence ---------------------------------------------------------------
def count(*answers, shares=()):
    keys = [str(i) * 43 for i in range(len(answers))]
    state = {
        "groups": [
            {
                "key": key,
                "counts": True,
                "locked": True,
                "opened": True,
                "problem": "",
                "answer": blind.Answer(**answer(**a)).model_dump(),
            }
            for key, a in zip(keys, answers)
        ],
        "shares": [
            {"from": keys[a], "other": keys[b], "what": w, "note": "said so"}
            for a, b, w in shares
        ],
    }
    return blind.outcome(state)


def test_ten_labs_with_one_dataset_are_about_one():
    same = [
        {"data": "Basil data 2026", "people": [f"P{i}"]} for i in range(10)
    ]
    assert count(*same)["independent"] == pytest.approx(1.1, abs=0.01)
    own = [{"data": f"Data {i}", "people": [f"P{i}"]} for i in range(10)]
    assert count(*own)["independent"] == 10


def test_it_says_why():
    found = count(
        {"data": "https://doi.org/10.1/ABC", "people": ["Oliver", "Emma"]},
        {"data": "doi:10.1/abc", "people": ["emma", "Cy"], "model": "llama3"},
    )
    shared = found["links"][0]["shared"]
    assert set(shared) == {"data", "people"} and shared["people"] == "Emma"
    assert found["links"][0]["dependence"] == 0.95
    assert found["results"][0]["independent"] == 1.03


def test_the_same_file_under_another_name():
    found = count(
        {"data": "First", "data_hash": "a" * 64, "people": []},
        {"data": "Second", "data_hash": "a" * 64, "people": []},
    )
    assert "same file" in found["links"][0]["shared"]["data"]


def test_a_group_can_say_what_it_shares():
    two = ({"data": "A", "people": []}, {"data": "B", "people": []})
    assert count(*two)["independent"] == 2
    found = count(*two, shares=[(0, 1, "funding")])
    assert found["links"][0]["shared"] == {"funding": "said so"}
    assert found["independent"] == 1.82


def test_empty_fields_are_not_something_in_common():
    found = count({"data": "A", "people": []}, {"data": "B", "people": []})
    assert found["links"] == []


# --- two servers that talk --------------------------------------------------------
class Reply:
    def __init__(self, status, data):
        self.status_code = status
        self.content = json.dumps(data).encode()
        self.json = lambda: json.loads(self.content)


@pytest.fixture
def connected(two, monkeypatch):
    a, b = two
    letters = []

    def post(url, body):
        letters.append(body)
        target = b if "elm" in url else a
        before = blind_store.os.environ["ASCH_BLIND_DB"]
        try:
            return Reply(200, target("answer_letter", body))
        except Problem as problem:
            return Reply(problem.status, {"detail": str(problem)})
        finally:
            monkeypatch.setenv("ASCH_BLIND_DB", before)

    monkeypatch.setattr(blind_store, "_post", post)
    a("add_group", b.card("https://elm.example"))
    return a, b, letters


def test_one_address_is_enough(connected):
    """Only b can be reached, like a laptop and a server."""
    a, b, _ = connected
    claim = start(a, b)
    a("exchange", b.key)
    a("lock", claim, answer())
    b("lock", claim, answer(data="Elm seeds", people=["Emma"]))
    a("exchange", b.key)
    for server in (a, b):
        found = server("one", claim)
        assert found["outcome"]["independent"] == 2
        assert not found["outcome"]["waiting"]


def test_letters_work_once_and_only_from_friends(
    connected, tmp_path, monkeypatch
):
    a, b, letters = connected
    start(a, b)
    a("exchange", b.key)
    with pytest.raises(Problem, match="doesn't know"):
        b("answer_letter", letters[0])  # recorded and sent again
    c = Server("Fir", tmp_path, monkeypatch)
    with pytest.raises(Problem, match="doesn't know"):
        b("answer_letter", c("letter_to", b.key))
    letter = a("letter_to", b.key)
    for change in ({"at": letter["at"] + 1}, {"from": b.key}, {"events": []}):
        with pytest.raises(Problem):
            b("answer_letter", {**letter, **change})
    other = a("letter_to", c.key)  # meant for someone else
    with pytest.raises(Problem):
        b("answer_letter", other)


def test_a_friend_only_gets_its_own_checks(connected, tmp_path, monkeypatch):
    a, b, _ = connected
    c = Server("Ash", tmp_path, monkeypatch)
    b("add_group", c.card())
    secret = start(b, c)
    a("exchange", b.key)
    assert secret not in [check["id"] for check in a("checks")]


def test_cards(two):
    a, b = two
    card = a.card("https://oak.example")
    assert blind_store.read_card(f"  {card}\n")["address"]
    with pytest.raises(Problem, match="your own"):
        a("add_group", card)
    bad = card[:-6] + ("A" * 6 if card[-6:] != "A" * 6 else "B" * 6)
    for text in (bad, "asch-group:", "hello there, not a card", "é" * 30):
        with pytest.raises(Problem):
            b("add_group", text)


@pytest.mark.parametrize(
    "address, safe",
    [
        ("https://oak.example", True),
        ("http://192.168.1.5:8000", True),
        ("http://100.101.1.1:8000", True),
        ("http://localhost:8000", True),
        ("http://oak.tail1.ts.net", True),
        ("http://oak.example", False),
        ("http://8.8.8.8", False),
        ("http://169.254.169.254", False),
        ("https://oak.example/other/path", False),
        ("https://a@oak.example", False),
        ("file:///etc/passwd", False),
        ("http://[broken", False),
        ("", False),
    ],
)
def test_addresses(address, safe):
    assert blind_store.is_safe(address) is safe


def test_anyone_can_check_the_proof(two, tmp_path):
    a, b = two
    claim = start(a, b)
    a("lock", claim, answer(data="Shared basil"))
    send(a, b, claim)
    b("lock", claim, answer(data="shared-basil", people=["Emma"]))
    file = tmp_path / "proof.json"
    send(b, a, claim)
    file.write_text(json.dumps(a("proof", claim)), encoding="utf-8")

    def verify():
        return subprocess.run(
            [sys.executable, "scripts/verify_blind_check.py", str(file)],
            capture_output=True,
            text=True,
            encoding="utf-8",
            env={**blind_store.os.environ, "PYTHONIOENCODING": "utf-8"},
        )

    done = verify()
    assert done.returncode == 0, done.stderr
    assert "2 groups say the claim holds" in done.stdout
    assert "1.05 independent" in done.stdout
    file.write_text(file.read_text().replace("holds", "fails", 1))
    done = verify()
    assert done.returncode == 1 and "Don't trust" in done.stderr


def test_the_same_event_on_every_computer():
    secret = Ed25519PrivateKey.from_private_bytes(bytes(range(32)))
    event = blind.make(
        secret, "Öak ☘", "lock", {"seal": "0" * 64}, 7, "1" * 64
    )
    assert blind.check(json.loads(json.dumps(event))) == event
    assert event["id"] == (
        "f7fb23a8750041367c4cccb9191328d650ff33448273aecc97a8d7e0a8a190b9"
    )


def test_the_api(two, monkeypatch):
    from fastapi.testclient import TestClient

    from api.main import app

    a, b = two
    monkeypatch.setenv("ASCH_REQUIRE_AUTH", "false")
    a("about_us")  # the API is a's server now
    api = TestClient(app, base_url="http://localhost")
    found = api.get("/api/blind").json()
    assert found["us"]["name"] == "Oak" and found["can"]["manage"]
    assert [g["name"] for g in found["groups"]] == ["Elm"]
    claim = {"title": "T", "claim": "C", "method": "M", "groups": [b.key]}
    made = api.post("/api/blind/claims", json=claim).json()
    assert api.get(f"/api/blind/claims/{made['id']}").json()["todo"]
    for bad in ("[" * 100_000, "no", "[]", "{}", '{"from": 1}'):
        sent = api.post("/api/blind/sync", content=bad)
        assert sent.status_code == 422, bad[:20]


def test_hidden_characters_do_not_fool_the_proof(two, tmp_path):
    a, b = two
    a("rename", "Oak\x1b[2K\r✅")
    claim = start(a, b)
    file = tmp_path / "proof.json"
    file.write_text(json.dumps(a("proof", claim)), encoding="utf-8")
    done = subprocess.run(
        [sys.executable, "scripts/verify_blind_check.py", str(file)],
        capture_output=True,
        env={**blind_store.os.environ, "PYTHONIOENCODING": "utf-8"},
    )
    assert done.returncode == 0 and b"\x1b" not in done.stdout
