"""Documents from your chats, and what each agent wrote for them."""

import json

from api.routers.conversations import get_store
from institution.registry import CATALOG
from network.store import Problem


def documents(owner: str) -> list:
    with get_store().connect() as db:
        return [
            dict(row)
            for row in db.execute(
                "SELECT a.id, a.conversation_id AS chat, a.title, "
                "c.title AS chat_title, a.updated_at AS at "
                "FROM conversation_artifacts a "
                "JOIN conversations c ON c.id = a.conversation_id "
                "WHERE a.owner = ? ORDER BY a.updated_at DESC LIMIT 50",
                (owner,),
            )
        ]


def document(owner: str, chat: str, document_id: str) -> dict:
    store = get_store()
    found = store.get_artifact(owner, chat, document_id)
    if not found:
        raise Problem(404, "That document isn't in your chats.")
    with store.connect() as db:
        title = db.execute(
            "SELECT title FROM conversations WHERE id = ?", (chat,)
        ).fetchone()["title"]
        asked = db.execute(
            "SELECT content FROM messages WHERE conversation_id = ? AND "
            "role = 'user' AND created_at <= (SELECT created_at FROM messages "
            "WHERE id = ?) ORDER BY created_at DESC LIMIT 1",
            (chat, found["message_id"]),
        ).fetchone()
    return {
        "title": title,
        "question": asked["content"] if asked else title,
        "body": found["content"],
        "parts": agents_of(store, chat, found["message_id"]),
    }


def agents_of(store, chat: str, message: str) -> list:
    """What the agents wrote before the answer in this message."""
    events = [
        (event["event"], json.loads(event["payload"]))
        for event in store.events(chat, 0)
    ]
    run = next(
        (
            data.get("run_id")
            for kind, data in events
            if kind == "message.finished" and data.get("id") == message
        ),
        None,
    )
    return [
        {
            "agent": data["name"],
            "college": CATALOG[data["name"]].college,
            "text": data["summary"],
        }
        for kind, data in events
        if kind == "agent.completed"
        and run
        and data.get("run_id") == run
        and data.get("name") in CATALOG
        and data.get("summary")
    ]
