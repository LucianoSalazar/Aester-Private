from __future__ import annotations

import threading
import uuid


class ConversationContext:
    """Contadores efímeros; el contenido y la memoria viven sólo en el backend central."""

    def __init__(self, max_turns: int = 0) -> None:
        self.session_id = str(uuid.uuid4())
        self._turn_count = 0
        self._pending_transcript = False
        self._lock = threading.Lock()

    def observe(self, payload: dict) -> None:
        if not isinstance(payload, dict):
            return
        event_type = str(payload.get("type") or "")
        with self._lock:
            if event_type == "transcript" and str(payload.get("text") or "").strip():
                self._pending_transcript = True
            elif event_type == "response" and self._pending_transcript:
                self._turn_count += 1
                self._pending_transcript = False

    def snapshot(self) -> dict:
        with self._lock:
            return {
                "session_id": self.session_id,
                "turn_count": self._turn_count,
                "pending_transcript": self._pending_transcript,
                "content_retained": False,
                "memory_owner": "backend",
            }

    def contains_reference_source(self, _text: str) -> bool:
        """Compatibilidad explícita: Presence nunca conserva contenido conversacional."""
        return False
