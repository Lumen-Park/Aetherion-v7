from abc import ABC, abstractmethod
from typing import Any, Dict, Optional

from core.protocol import StrictLLMWrapper


class CollegeAgent(ABC):
    college: str = "Unknown"
    expertise: str = "General"

    def __init__(self, name: str, model: Optional[str] = None):
        self.name = name
        self.llm = StrictLLMWrapper(model=model)
        self.system_prompt = self._build_system_prompt()

    @abstractmethod
    def _build_system_prompt(self) -> str:
        pass

    def analyze(
        self, query: str, context: Optional[Dict] = None
    ) -> Dict[str, Any]:
        schema = {
            "type": "object",
            "properties": {
                "assessment": {"type": "string"},
                "confidence": {"type": "number"},
                "concerns": {"type": "array", "items": {"type": "string"}},
                "recommendations": {
                    "type": "array",
                    "items": {"type": "string"},
                },
            },
            "required": ["assessment", "confidence"],
        }
        prompt = f"As a {self.expertise} expert, analyze:\nQUERY: {query}\nCONTEXT: {context or 'None'}"
        return self.llm.generate_structured(
            prompt, schema, system=self.system_prompt
        )["data"]

    def try_analyze(
        self, query: str, context: Optional[Dict] = None
    ) -> Dict[str, Any]:
        """Like analyze(), but one broken expert can't sink the whole panel."""
        try:
            return self.analyze(query, context)
        except Exception as e:
            return {
                "assessment": f"{self.name} could not answer: {e}",
                "confidence": 0.0,
                "concerns": [],
                "recommendations": [],
            }

    def __repr__(self):
        return f"<{self.name} ({self.college})>"
