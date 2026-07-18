from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime
from threading import RLock


VOICE_STATES = {
    "idle",
    "listening",
    "transcribing",
    "transcribing_partial",
    "transcribing_final",
    "thinking",
    "speaking",
    "error",
}


@dataclass
class VoiceState:
    state: str = "idle"
    message: str = "Listo"
    listening: bool = False
    transcribing: bool = False
    thinking: bool = False
    speaking: bool = False
    last_error: str = ""
    last_transcript: str = ""
    last_response: str = ""
    updated_at: str = field(default_factory=lambda: datetime.now().isoformat(timespec="seconds"))


class VoiceStateStore:
    def __init__(self):
        self._lock = RLock()
        self._state = VoiceState()

    def set(self, state: str, message: str = "", **extra) -> dict:
        if state not in VOICE_STATES:
            state = "error"
        with self._lock:
            self._state.state = state
            self._state.message = message or self._default_message(state)
            self._state.listening = state == "listening"
            self._state.transcribing = state in {"transcribing", "transcribing_partial", "transcribing_final"}
            self._state.thinking = state == "thinking"
            self._state.speaking = state == "speaking"
            self._state.updated_at = datetime.now().isoformat(timespec="seconds")
            for key, value in extra.items():
                if hasattr(self._state, key):
                    setattr(self._state, key, value)
            if state != "error" and "last_error" not in extra:
                self._state.last_error = ""
            return self.snapshot()

    def snapshot(self) -> dict:
        with self._lock:
            return {
                "state": self._state.state,
                "message": self._state.message,
                "listening": self._state.listening,
                "transcribing": self._state.transcribing,
                "thinking": self._state.thinking,
                "speaking": self._state.speaking,
                "last_error": self._state.last_error,
                "last_transcript": self._state.last_transcript,
                "last_response": self._state.last_response,
                "updated_at": self._state.updated_at,
            }

    @staticmethod
    def _default_message(state: str) -> str:
        return {
            "idle": "Listo",
            "listening": "Escuchando...",
            "transcribing": "Transcribiendo...",
            "transcribing_partial": "Transcribiendo...",
            "transcribing_final": "Transcribiendo...",
            "thinking": "Pensando...",
            "speaking": "Hablando...",
            "error": "Error de voz",
        }.get(state, "Listo")
