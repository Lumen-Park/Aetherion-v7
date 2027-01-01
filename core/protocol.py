"""
Asch Standard Inter‑Agent Protocol (SIP)
All communication between agents MUST use this format.
"""

from __future__ import annotations

import json
import os
import re
import threading
import time
import uuid
import warnings
from dataclasses import asdict, dataclass, field
from enum import Enum
from typing import Any, Dict, List, Optional

import httpx

try:
    import ollama  # noqa: F401

    OLLAMA_AVAILABLE = True
except ImportError:
    OLLAMA_AVAILABLE = False
    warnings.warn(
        "ollama not installed. LLM features will be disabled.", ImportWarning
    )


class Priority(Enum):
    CRITICAL = "critical"
    HIGH = "high"
    MEDIUM = "medium"
    LOW = "low"
    OPTIONAL = "optional"


class Verdict(Enum):
    APPROVE = "approve"
    REJECT = "reject"
    REVISION = "revision"
    ABSTAIN = "abstain"


@dataclass
class AgentMessage:
    from_agent: str
    to_agent: str
    task_id: str
    priority: Priority = Priority.MEDIUM
    payload: Dict[str, Any] = field(default_factory=dict)
    timestamp: float = field(default_factory=time.time)
    message_id: str = field(default_factory=lambda: str(uuid.uuid4()))
    trace: List[str] = field(default_factory=list)

    def to_json(self) -> str:
        data = asdict(self)
        if isinstance(self.priority, Enum):
            data["priority"] = self.priority.value
        return json.dumps(data, indent=2, default=str)

    @classmethod
    def from_json(cls, data: str) -> AgentMessage:
        raw = json.loads(data)
        raw["priority"] = Priority(raw["priority"])
        return cls(**raw)

    def add_to_trace(self, agent_name: str) -> None:
        self.trace.append(agent_name)

    def create_reply(
        self, from_agent: str, payload: Dict[str, Any]
    ) -> AgentMessage:
        new_trace = self.trace + [self.from_agent]
        return AgentMessage(
            from_agent=from_agent,
            to_agent=self.from_agent,
            task_id=self.task_id,
            priority=self.priority,
            payload=payload,
            trace=new_trace,
        )


def _extract_json_object(text: str) -> str:
    r"""
    Reliably extract the first complete JSON object from text.
    Handles nested braces correctly. Replaces the greedy r'\{.*\}' regex.
    """
    start = text.find("{")
    if start == -1:
        return "{}"
    depth = 0
    for i, ch in enumerate(text[start:], start):
        if ch == "{":
            depth += 1
        elif ch == "}":
            depth -= 1
            if depth == 0:
                return text[start : i + 1]
    return "{}"


def _extract_json_array(text: str) -> str:
    r"""
    Reliably extract the first complete JSON array from text.
    Handles nested brackets correctly.
    """
    start = text.find("[")
    if start == -1:
        return "[]"
    depth = 0
    for i, ch in enumerate(text[start:], start):
        if ch == "[":
            depth += 1
        elif ch == "]":
            depth -= 1
            if depth == 0:
                return text[start : i + 1]
    return "[]"


class LLMWrapper:
    """Unified interface to Ollama with confidence scoring and source comparison."""

    PING_CACHE_SECONDS = 5

    def __init__(self, model: str = None, temperature: float = 0.7):
        self.model = model or os.getenv("OLLAMA_MODEL", "llama3")
        self.temperature = temperature
        self.host = os.getenv("OLLAMA_HOST", "http://localhost:11434")
        self._client = None
        self._checked_at = 0.0
        self._online = False
        self._lock = threading.Lock()
        self._logger = None

    def _get_logger(self):
        if self._logger is None:
            from utils.logger import AschLogger

            self._logger = AschLogger()
        return self._logger

    @property
    def client(self):
        """Ollama client, or None when we are in test mode / not installed."""
        if os.getenv("ASCH_TEST_MODE") == "true" or not OLLAMA_AVAILABLE:
            return None
        with self._lock:
            if self._client is None:
                self._client = ollama.Client(host=self.host)
            return self._client

    @property
    def available(self) -> bool:
        """
        True if we can really talk to Ollama (test mode counts as yes).
        The answer is cached for a few seconds so we don't spam the server.
        """
        if os.getenv("ASCH_TEST_MODE") == "true":
            return True
        if self.client is None:
            return False
        if time.time() - self._checked_at > self.PING_CACHE_SECONDS:
            try:
                httpx.get(
                    self._base_url() + "/api/tags", timeout=3
                ).raise_for_status()
                self._online = True
            except Exception as e:
                self._online = False
                self._get_logger().warning(f"Ollama not reachable: {e}")
            self._checked_at = time.time()
        return self._online

    def _base_url(self) -> str:
        host = self.host if "://" in self.host else f"http://{self.host}"
        return host.rstrip("/")

    def generate(
        self,
        prompt: str,
        system: Optional[str] = None,
        model: Optional[str] = None,
        temperature: Optional[float] = None,
        think: Any = None,
    ) -> Dict[str, Any]:
        if not self.available or self.client is None:
            return self._mock_response(prompt)

        model_name = model or self.model
        temp = temperature if temperature is not None else self.temperature

        messages = []
        if system:
            messages.append({"role": "system", "content": system})
        messages.append({"role": "user", "content": prompt})

        try:
            response = self.client.chat(
                model=model_name,
                messages=messages,
                options={"temperature": temp},
                think=think,
            )
            content = response["message"]["content"]
            confidence = self._estimate_confidence(content)

            return {
                "content": content,
                "confidence": confidence,
                "model": model_name,
                "mock": False,
                "usage": {
                    "eval_count": response.get("eval_count", 0),
                    "prompt_eval_count": response.get("prompt_eval_count", 0),
                },
            }
        except Exception as e:
            self._get_logger().error(f"LLM generation error: {e}")
            return self._mock_response(prompt)

    def _mock_response(self, prompt: str) -> Dict[str, Any]:
        """
        Returns a clearly flagged mock response.
        The 'mock' key lets callers detect and handle unavailability explicitly.
        """
        return {
            "content": f"[MOCK] Ollama unavailable. Prompt: {prompt[:100]}...",
            "confidence": 0.0,
            "model": "mock",
            "mock": True,
            "usage": {"eval_count": 0, "prompt_eval_count": 0},
        }

    def _estimate_confidence(self, text: str) -> float:
        hedging_phrases = [
            "might",
            "could",
            "possibly",
            "maybe",
            "I think",
            "perhaps",
            "not sure",
            "uncertain",
            "likely",
            "probably",
            "may be",
        ]
        text_lower = text.lower()
        hedge_count = sum(1 for h in hedging_phrases if h in text_lower)
        confidence = max(0.3, 1.0 - (hedge_count * 0.1))
        return min(0.95, confidence)

    def compare_sources(self, claims: List[Dict[str, str]]) -> Dict[str, Any]:
        prompt = f"""
        Analyze these sources and identify the consensus view.

        Sources:
        {json.dumps(claims, indent=2)}

        Return a JSON object with:
        - consensus: the agreed-upon facts (string)
        - top_3_sources: indices of the most reliable sources (list of ints)
        - confidence: 0-1 score for the consensus
        """
        response = self.generate(prompt)
        try:
            return json.loads(_extract_json_object(response["content"]))
        except Exception:
            pass
        return {
            "consensus": None,
            "top_3_sources": list(range(min(3, len(claims)))),
            "confidence": 0.3,
        }

    def chat(
        self, messages: List[Dict[str, str]], model: Optional[str] = None
    ) -> Dict[str, Any]:
        if not self.available or self.client is None:
            return self._mock_response(messages[-1]["content"])
        model_name = model or self.model
        try:
            response = self.client.chat(model=model_name, messages=messages)
            content = response["message"]["content"]
            confidence = self._estimate_confidence(content)
            return {
                "content": content,
                "confidence": confidence,
                "model": model_name,
                "mock": False,
                "usage": {"eval_count": response.get("eval_count", 0)},
            }
        except Exception as e:
            self._get_logger().error(f"Chat error: {e}")
            return self._mock_response(messages[-1]["content"])

    def embed(
        self, text: str, model: str = "nomic-embed-text"
    ) -> Optional[List[float]]:
        if not self.available:
            return None
        try:
            response = self.client.embeddings(model=model, prompt=text)
            return response["embedding"]
        except Exception:
            return None


class StrictLLMWrapper(LLMWrapper):
    """LLM wrapper that makes Ollama answer with JSON matching a schema."""

    def generate_structured(
        self, prompt: str, schema: Dict, system: str = None
    ) -> Dict:
        if not self.available or self.client is None:
            raise RuntimeError(f"Ollama is not running at {self.host}")

        messages = []
        if system:
            messages.append({"role": "system", "content": system})
        messages.append({"role": "user", "content": prompt})

        # format=schema works on every model, tool calling does not (llama3!)
        response = self.client.chat(
            model=self.model, messages=messages, format=schema
        )
        content = response["message"]["content"]
        try:
            data = json.loads(_extract_json_object(content))
        except ValueError as e:
            raise ValueError("LLM did not produce structured output") from e

        missing = [k for k in schema.get("required", []) if k not in data]
        if missing:
            raise ValueError(f"LLM answer is missing fields: {missing}")
        return {
            "data": data,
            "confidence": self._estimate_confidence(content),
            "model": self.model,
        }


class ToolEnabledLLMWrapper(StrictLLMWrapper):
    """LLM wrapper that can invoke external tools via function calling."""

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.tools = {}

    def register_tool(
        self, name: str, func: callable, description: str, parameters: Dict
    ):
        """Register a callable tool that the LLM can invoke."""
        self.tools[name] = {
            "func": func,
            "description": description,
            "parameters": parameters,
        }

    def generate_with_tools(self, prompt: str, system: str = None) -> Dict:
        """Generate a response that may include tool calls."""
        tools_schema = [
            {
                "type": "function",
                "function": {
                    "name": name,
                    "description": info["description"],
                    "parameters": info["parameters"],
                },
            }
            for name, info in self.tools.items()
        ]

        messages = []
        if system:
            messages.append({"role": "system", "content": system})
        messages.append({"role": "user", "content": prompt})

        response = self.client.chat(
            model=self.model,
            messages=messages,
            tools=tools_schema,
        )

        if response["message"].get("tool_calls"):
            tool_results = []
            for tool_call in response["message"]["tool_calls"]:
                func_name = tool_call["function"]["name"]
                args = tool_call["function"]["arguments"]
                if isinstance(args, str):
                    args = json.loads(args)
                if func_name in self.tools:
                    result = self.tools[func_name]["func"](**args)
                    tool_results.append({"name": func_name, "result": result})
            return {
                "tool_calls": tool_results,
                "content": response["message"].get("content", ""),
            }

        return {"content": response["message"].get("content", "")}


class MessageValidator:
    @staticmethod
    def validate(message: AgentMessage) -> bool:
        required = ["from_agent", "to_agent", "task_id"]
        for f in required:
            if not getattr(message, f, None):
                return False
        return True

    @staticmethod
    def is_valid_json(data: str) -> bool:
        try:
            msg = AgentMessage.from_json(data)
            return MessageValidator.validate(msg)
        except Exception:
            return False


class ProtocolRegistry:
    def __init__(self):
        self.handlers: Dict[str, callable] = {}

    def register(self, agent_name: str, handler: callable) -> None:
        self.handlers[agent_name] = handler

    def route(self, message: AgentMessage) -> Optional[Dict[str, Any]]:
        handler = self.handlers.get(message.to_agent)
        if handler:
            return handler(message)
        return None

    def broadcast(
        self, message: AgentMessage, exclude: List[str] = None
    ) -> Dict[str, Any]:
        exclude = exclude or []
        results = {}
        for agent_name, handler in self.handlers.items():
            if agent_name not in exclude:
                msg_copy = AgentMessage(
                    from_agent=message.from_agent,
                    to_agent=agent_name,
                    task_id=message.task_id,
                    priority=message.priority,
                    payload=message.payload.copy(),
                    trace=message.trace + [message.from_agent],
                )
                results[agent_name] = handler(msg_copy)
        return results


__all__ = [
    "Priority",
    "Verdict",
    "AgentMessage",
    "LLMWrapper",
    "StrictLLMWrapper",
    "ToolEnabledLLMWrapper",
    "MessageValidator",
    "ProtocolRegistry",
]
