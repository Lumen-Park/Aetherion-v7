"""The network's database. One SQLite file, like the chats."""

import os
import sqlite3
import time
import uuid
from contextlib import contextmanager

SCHEMA = """
CREATE TABLE IF NOT EXISTS people (
    id TEXT PRIMARY KEY, owner TEXT UNIQUE, name TEXT NOT NULL,
    position TEXT NOT NULL DEFAULT '', institution TEXT NOT NULL DEFAULT '',
    department TEXT NOT NULL DEFAULT '', country TEXT NOT NULL DEFAULT '',
    bio TEXT NOT NULL DEFAULT '', link TEXT NOT NULL DEFAULT '',
    fields TEXT NOT NULL DEFAULT '[]', hidden TEXT NOT NULL DEFAULT '[]',
    follows TEXT NOT NULL DEFAULT '[]', listed INTEGER NOT NULL DEFAULT 1,
    joined_at REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS follows (
    person TEXT NOT NULL REFERENCES people(id),
    target TEXT NOT NULL REFERENCES people(id),
    PRIMARY KEY (person, target)
);
CREATE TABLE IF NOT EXISTS notices (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    person TEXT NOT NULL REFERENCES people(id), text TEXT NOT NULL,
    link TEXT NOT NULL, at REAL NOT NULL, read INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS notices_person ON notices(person, id);

CREATE TABLE IF NOT EXISTS rooms (
    id TEXT PRIMARY KEY, kind TEXT NOT NULL, title TEXT NOT NULL,
    question TEXT NOT NULL, field TEXT NOT NULL,
    opened_by TEXT NOT NULL REFERENCES people(id), at REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS members (
    room TEXT NOT NULL REFERENCES rooms(id),
    person TEXT NOT NULL REFERENCES people(id),
    state TEXT NOT NULL, at REAL NOT NULL, PRIMARY KEY (room, person)
);
-- people who chose to read the answers without giving their own first
CREATE TABLE IF NOT EXISTS readers (
    room TEXT NOT NULL REFERENCES rooms(id),
    person TEXT NOT NULL REFERENCES people(id), PRIMARY KEY (room, person)
);
CREATE TABLE IF NOT EXISTS answers (
    room TEXT NOT NULL REFERENCES rooms(id),
    person TEXT NOT NULL REFERENCES people(id), text TEXT NOT NULL,
    sure INTEGER NOT NULL, blind INTEGER NOT NULL, at REAL NOT NULL,
    PRIMARY KEY (room, person)
);
-- someone changed their mind; the first answer stays in answers
CREATE TABLE IF NOT EXISTS changes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    room TEXT NOT NULL REFERENCES rooms(id),
    person TEXT NOT NULL REFERENCES people(id), text TEXT NOT NULL,
    reason TEXT NOT NULL, at REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    room TEXT NOT NULL REFERENCES rooms(id),
    person TEXT NOT NULL REFERENCES people(id), text TEXT NOT NULL,
    at REAL NOT NULL, hidden_by TEXT REFERENCES people(id),
    hidden_reason TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS messages_room ON messages(room, id);

CREATE TABLE IF NOT EXISTS records (
    id TEXT PRIMARY KEY, room TEXT REFERENCES rooms(id), kind TEXT NOT NULL,
    title TEXT NOT NULL, question TEXT NOT NULL, field TEXT NOT NULL,
    licence TEXT NOT NULL, at REAL NOT NULL, published_at REAL,
    published_revision INTEGER, withdrawn_at REAL,
    withdrawn_by TEXT REFERENCES people(id),
    withdrawn_reason TEXT NOT NULL DEFAULT '',
    judges_error TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS authors (
    record TEXT NOT NULL REFERENCES records(id),
    person TEXT NOT NULL REFERENCES people(id),
    agreed INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (record, person)
);
CREATE TABLE IF NOT EXISTS revisions (
    record TEXT NOT NULL REFERENCES records(id), number INTEGER NOT NULL,
    body TEXT NOT NULL, evidence TEXT NOT NULL, note TEXT NOT NULL,
    person TEXT NOT NULL REFERENCES people(id), at REAL NOT NULL,
    PRIMARY KEY (record, number)
);
-- there is no delete for objections anywhere, on purpose
CREATE TABLE IF NOT EXISTS objections (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    record TEXT NOT NULL REFERENCES records(id), revision INTEGER NOT NULL,
    person TEXT REFERENCES people(id), judge TEXT, reason TEXT NOT NULL,
    at REAL NOT NULL, outcome TEXT NOT NULL DEFAULT 'open',
    closed_by TEXT REFERENCES people(id), closed_at REAL,
    CHECK ((person IS NULL) <> (judge IS NULL))
);
CREATE INDEX IF NOT EXISTS objections_record ON objections(record);
CREATE TABLE IF NOT EXISTS replies (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    objection INTEGER NOT NULL REFERENCES objections(id),
    person TEXT NOT NULL REFERENCES people(id), text TEXT NOT NULL,
    at REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS votes (
    record TEXT NOT NULL REFERENCES records(id), revision INTEGER NOT NULL,
    judge TEXT NOT NULL, verdict TEXT NOT NULL, score REAL NOT NULL,
    reasoning TEXT NOT NULL, own_answer TEXT NOT NULL, model TEXT NOT NULL,
    at REAL NOT NULL, PRIMARY KEY (record, revision, judge)
);
CREATE TABLE IF NOT EXISTS reviews (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    record TEXT NOT NULL REFERENCES records(id), revision INTEGER NOT NULL,
    person TEXT NOT NULL REFERENCES people(id), text TEXT NOT NULL,
    at REAL NOT NULL, UNIQUE (record, revision, person)
);
CREATE TABLE IF NOT EXISTS useful (
    review INTEGER NOT NULL REFERENCES reviews(id),
    person TEXT NOT NULL REFERENCES people(id), PRIMARY KEY (review, person)
);
CREATE TABLE IF NOT EXISTS attempts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    record TEXT NOT NULL REFERENCES records(id), revision INTEGER NOT NULL,
    person TEXT NOT NULL REFERENCES people(id), same INTEGER NOT NULL,
    link TEXT NOT NULL, text TEXT NOT NULL, at REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS saved (
    person TEXT NOT NULL REFERENCES people(id),
    record TEXT NOT NULL REFERENCES records(id), at REAL NOT NULL,
    PRIMARY KEY (person, record)
);

-- a college review: colleges check a text, then the judges, then the owner
CREATE TABLE IF NOT EXISTS college_reviews (
    id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES people(id),
    president TEXT NOT NULL REFERENCES people(id), title TEXT NOT NULL,
    question TEXT NOT NULL, body TEXT NOT NULL, colleges TEXT NOT NULL,
    record TEXT REFERENCES records(id), stage TEXT NOT NULL, at REAL NOT NULL,
    agree TEXT NOT NULL DEFAULT '', disagree TEXT NOT NULL DEFAULT '',
    packet TEXT NOT NULL DEFAULT '', fingerprint TEXT NOT NULL DEFAULT '',
    judges_error TEXT NOT NULL DEFAULT '', reason TEXT NOT NULL DEFAULT ''
);
-- what the agents wrote for it, copied from the chat
CREATE TABLE IF NOT EXISTS college_parts (
    review TEXT NOT NULL REFERENCES college_reviews(id),
    agent TEXT NOT NULL, college TEXT NOT NULL, text TEXT NOT NULL
);
-- three places per college. No person and no model means it's empty.
CREATE TABLE IF NOT EXISTS college_places (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    review TEXT NOT NULL REFERENCES college_reviews(id),
    college TEXT NOT NULL, person TEXT REFERENCES people(id), model TEXT,
    holds_up TEXT, text TEXT NOT NULL DEFAULT '',
    objection TEXT NOT NULL DEFAULT '', done_at REAL,
    skipped INTEGER NOT NULL DEFAULT 0, UNIQUE (review, college, person)
);
CREATE INDEX IF NOT EXISTS college_places_person ON college_places(person);
CREATE TABLE IF NOT EXISTS college_answers (
    place INTEGER NOT NULL REFERENCES college_places(id),
    judge TEXT NOT NULL, holds INTEGER NOT NULL, text TEXT NOT NULL,
    model TEXT NOT NULL, at REAL NOT NULL, PRIMARY KEY (place, judge)
);
CREATE TABLE IF NOT EXISTS college_votes (
    review TEXT NOT NULL REFERENCES college_reviews(id),
    judge TEXT NOT NULL, verdict TEXT NOT NULL, score REAL NOT NULL,
    reasoning TEXT NOT NULL, fingerprint TEXT NOT NULL, model TEXT NOT NULL,
    at REAL NOT NULL, PRIMARY KEY (review, judge)
);
-- the clerk's log. Each line has a hash of the line before it.
CREATE TABLE IF NOT EXISTS college_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    review TEXT NOT NULL REFERENCES college_reviews(id),
    person TEXT REFERENCES people(id), text TEXT NOT NULL,
    at REAL NOT NULL, hash TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS college_log_review ON college_log(review, id);
"""

_ready = set()


class Problem(Exception):
    """Something the person can fix. The API sends the text back to them."""

    def __init__(self, status: int, text: str):
        super().__init__(text)
        self.status = status


def path() -> str:
    return os.getenv("ASCH_NETWORK_DB", "./data/network.sqlite3")


@contextmanager
def connect():
    file = os.path.abspath(path())
    if file not in _ready:
        os.makedirs(os.path.dirname(file), exist_ok=True)
    db = sqlite3.connect(file, timeout=10)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys = ON")
    try:
        if file not in _ready:
            db.execute("PRAGMA journal_mode = WAL")
            db.executescript(SCHEMA)
            _ready.add(file)
        with db:  # commits, or rolls back if something goes wrong
            # one writer at a time, so a check and its write can't be split
            db.execute("BEGIN IMMEDIATE")
            yield db
    finally:
        db.close()


def new_id() -> str:
    return uuid.uuid4().hex


def now() -> float:
    return time.time()


def insert(db, table: str, **values) -> int:
    names = ", ".join(values)
    marks = ", ".join("?" * len(values))
    return db.execute(
        f"INSERT INTO {table} ({names}) VALUES ({marks})",  # nosec B608
        tuple(values.values()),
    ).lastrowid


def notify(db, people, text: str, link: str):
    for person in set(people):
        insert(db, "notices", person=person, text=text, link=link, at=now())
