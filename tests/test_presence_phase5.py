from __future__ import annotations

import os
from pathlib import Path

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")

from PySide6.QtWidgets import QApplication

from presence.conversation import ConversationContext
from presence.orb_widget import PresenceOrb
from presence.voice_controller import PresenceVoiceController


ROOT = Path(__file__).resolve().parents[1]


class ConfigurableFakeEngine:
    def __init__(self, *_):
        self.capture_mode = "push_to_talk"
        self.auto_send = False
        self.silence_timeout_ms = 0

    def start_push_to_talk(self, _callback):
        return {"success": True}

    def cancel(self, callback=None):
        if callback:
            callback({"state": "idle"})
        return {"success": True}


def test_private_one_shot_engine_configuration_and_silence_timeout() -> None:
    app = QApplication.instance() or QApplication([])
    orb = PresenceOrb()
    controller = PresenceVoiceController(ROOT, "http://127.0.0.1:9999", orb, engine_factory=ConfigurableFakeEngine)
    assert controller.continuous_enabled is False
    assert controller.engine.capture_mode == "push_to_talk"
    assert controller.engine.auto_send is True
    assert controller.engine.silence_timeout_ms == controller.command_silence_ms
    assert 700 <= controller.command_silence_ms <= 900
    orb.close()


def test_is_speaking_flag_coordinates_tts_and_hotword_guard() -> None:
    app = QApplication.instance() or QApplication([])
    orb = PresenceOrb()
    controller = PresenceVoiceController(ROOT, "http://127.0.0.1:9999", orb, engine_factory=ConfigurableFakeEngine)
    controller._handle_event({"type": "state", "state": "speaking"})
    assert controller.is_speaking is True
    assert controller.microphone_active is False
    controller._handle_event({"type": "state", "state": "idle"})
    assert controller.is_speaking is False
    orb.close()


def test_five_turns_keep_only_diagnostics_not_parallel_memory() -> None:
    context = ConversationContext()
    session_id = context.session_id
    turns = [
        ("Compré una bicicleta roja.", "Entendido: compraste una bicicleta roja."),
        ("¿Cuánto costó eso?", "Eso se refiere a la bicicleta roja."),
        ("Guarda eso.", "Guardé esa compra."),
        ("Recuérdame eso mañana.", "Recordaré la compra mañana."),
        ("¿Qué color tenía?", "Era roja."),
    ]
    for transcript, response in turns:
        context.observe({"type": "transcript", "text": transcript})
        context.observe({"type": "response", "text": response})
    snapshot = context.snapshot()
    assert context.session_id == session_id
    assert snapshot["turn_count"] == 5
    assert snapshot["content_retained"] is False
    assert snapshot["memory_owner"] == "backend"
    assert context.contains_reference_source("bicicleta roja") is False
    assert context.contains_reference_source("eso") is False
