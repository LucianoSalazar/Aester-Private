from __future__ import annotations

import json
from pathlib import Path

from PySide6.QtCore import QObject, Signal, Slot

from .voice_engine import NativeVoiceEngine


class AesterVoiceBridge(QObject):
    event = Signal(str)

    def __init__(self, root: Path, backend_url: str):
        super().__init__()
        self.engine = NativeVoiceEngine(root, backend_url)

    def emit_event(self, payload: dict) -> None:
        try:
            self.event.emit(json.dumps(payload, ensure_ascii=True))
        except Exception:
            pass

    @Slot(result=str)
    def status(self) -> str:
        return self._json({"success": True, "status": self.engine.get_status()})

    @Slot(result=str)
    def startPushToTalk(self) -> str:
        try:
            return self._json(self.engine.start_push_to_talk(self.emit_event))
        except Exception as exc:
            payload = {"success": False, "message": f"No pude iniciar voz nativa: {str(exc)[:120]}"}
            self.emit_event({"type": "error", "state": "error", "message": payload["message"]})
            return self._json(payload)

    @Slot(result=str)
    def cancel(self) -> str:
        return self._json(self.engine.cancel(self.emit_event))

    @Slot(str, result=str)
    def speak(self, text: str) -> str:
        return self._json(self.engine.speak_text(text, self.emit_event))

    @Slot(result=str)
    def stopSpeaking(self) -> str:
        self.engine.tts.stop()
        self.emit_event({"type": "state", "state": "idle", "message": "Listo"})
        return self._json({"success": True, "message": "Voz detenida."})

    @Slot(str, result=str)
    def configure(self, raw_settings: str) -> str:
        try:
            settings = json.loads(raw_settings or "{}")
            return self._json(self.engine.configure_preferences(settings))
        except Exception as exc:
            return self._json({"success": False, "message": f"Configuracion de voz invalida: {str(exc)[:100]}"})

    @staticmethod
    def _json(payload: dict) -> str:
        try:
            return json.dumps(payload, ensure_ascii=True)
        except Exception:
            return '{"success":false,"message":"Error serializando respuesta de voz."}'
