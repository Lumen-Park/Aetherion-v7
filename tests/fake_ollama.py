"""
A tiny pretend Ollama. Tests use it to run the whole pipeline without a real
model. You can also run it yourself to click around the dashboard:

    python tests/fake_ollama.py
"""

import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

# the last one can't answer questions, so the app should never offer it
MODELS = {
    "llama3:latest": "llama",
    "llama3.1:8b": "llama",
    "qwen3.5:9b": "qwen35",
    "nomic-embed-text:latest": "nomic-bert",
}
CODE = "```python\ndef add(a, b):\n    return a + b\n\nprint(add(2, 3))\n```"


def answer(prompt: str, wants_schema: bool, system: str = "") -> str:
    """Pick a believable answer by looking at what was asked."""
    if "You are panel judge" in system:
        vote = {"verdict": "approve", "confidence": 0.9}
        return json.dumps({**vote, "reason": "Looks fine."})
    if wants_schema:
        return json.dumps({"assessment": "Looks fine", "confidence": 0.9})
    if "one of seven judges" in prompt:
        return "Add both numbers and return it.\nAnswer: a + b"
    if "on the Asch judge panel" in prompt:
        vote = {"verdict": "approve", "confidence": 0.9, "score": 9}
        return json.dumps({**vote, "reasoning": "Simple and correct."})
    if "You check other people's work" in prompt:
        review = {"holds_up": "yes", "text": "I checked it, it adds up."}
        return json.dumps(review)
    if "You are the Curator" in prompt:
        return '["MathematicianAgent", "StatisticianAgent"]'
    if "Refine this vague goal" in prompt:
        return '{"refined_goal": "Write add(a, b)"}'
    if "Review this code" in prompt:
        return '{"requires_changes": false, "feedback": "ok", "score": 9}'
    if "potential issues" in prompt:
        return '{"passed": true, "issues": "", "edge_cases": []}'
    if "Write code to accomplish" in prompt:
        return CODE
    if "JSON list of strings" in prompt:
        return '["empty input"]'
    if "Input: " in prompt:  # the sanitizer, give the text back
        return prompt.split("Input: ", 1)[1].strip()
    return "This is a fake answer from tests/fake_ollama.py."


class Handler(BaseHTTPRequestHandler):
    def _send(self, body: dict):
        data = json.dumps(body).encode() + b"\n"
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        models = [
            {"name": name, "model": name, "details": {"family": family}}
            for name, family in MODELS.items()
        ]
        self._send({"models": models})

    def do_POST(self):
        size = int(self.headers["Content-Length"])
        request = json.loads(self.rfile.read(size))
        self.server.requests.append(request)
        messages = request["messages"]
        content = answer(
            messages[-1]["content"],
            bool(request.get("format")),
            messages[0]["content"],
        )
        message = {"role": "assistant", "content": content}
        self._send(
            {"model": request["model"], "message": message, "done": True}
        )

    def log_message(self, *args):
        pass


def make_server(port: int = 0) -> ThreadingHTTPServer:
    server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    server.requests = []
    return server


if __name__ == "__main__":
    print("Fake Ollama on http://127.0.0.1:11434 (Ctrl+C to stop)")
    make_server(11434).serve_forever()
