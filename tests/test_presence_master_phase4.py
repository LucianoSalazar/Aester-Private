from __future__ import annotations

import os
from pathlib import Path

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")

from PySide6.QtWidgets import QApplication

from presence.conversation import ConversationContext
from presence.orb_widget import PresenceOrb
from presence.voice_controller import PresenceVoiceController, _intent_class_from_route


ROOT = Path(__file__).resolve().parents[1]


class TurnAwareEngine:
    def __init__(self, *_):
        self.capture_mode = "push_to_talk"
        self.auto_send = True
        self.silence_timeout_ms = 0
        self.max_record_seconds = 0
        self.turn_context = None

    def set_turn_context(self, turn_id, trigger_type):
        self.turn_context = (turn_id, trigger_type)

    def start_push_to_talk(self, _callback):
        return {"success": True}

    def cancel(self, callback=None):
        if callback:
            callback({"type": "state", "state": "idle"})
        return {"success": True}


def test_presence_retains_no_parallel_conversation_content() -> None:
    context = ConversationContext()
    context.observe({"type": "transcript", "text": "dato privado de prueba"})
    context.observe({"type": "response", "text": "respuesta privada de prueba"})
    snapshot = context.snapshot()
    assert snapshot["turn_count"] == 1
    assert snapshot["content_retained"] is False
    assert snapshot["memory_owner"] == "backend"
    assert "turns" not in snapshot
    assert "dato privado" not in repr(context.__dict__)


def test_latency_turn_id_is_forwarded_to_the_official_engine() -> None:
    _app = QApplication.instance() or QApplication([])
    orb = PresenceOrb()
    controller = PresenceVoiceController(
        ROOT, "http://127.0.0.1:9999", orb, engine_factory=TurnAwareEngine
    )
    assert controller.activate_from_click()["success"] is True
    assert controller.engine.turn_context == (controller.current_trace.turn_id, "click")
    orb.close()


def test_backend_metadata_populates_trace_without_inventing_first_token() -> None:
    _app = QApplication.instance() or QApplication([])
    orb = PresenceOrb()
    controller = PresenceVoiceController(
        ROOT, "http://127.0.0.1:9999", orb, engine_factory=TurnAwareEngine
    )
    controller.activate_from_click()
    controller._handle_telemetry(
        "backend_metadata",
        {
            "route_kind": "n8n_action",
            "action": "weather_request",
            "http_status": 200,
            "payload_ok": True,
        },
    )
    controller._handle_telemetry("backend_complete", {"timestamp": 1234.0, "status": 200})
    trace = controller.current_trace.data
    assert trace["intent_classified"] == "n8n_action"
    assert trace["action_name"] == "weather_request"
    assert trace["n8n_status_code"] == 200
    assert trace["first_token_ts"] == 0
    orb.close()


def test_route_metadata_mapping_is_not_a_parallel_action_classifier() -> None:
    assert _intent_class_from_route("chat") == "conversation"
    assert _intent_class_from_route("app_action") == "local_action"
    assert _intent_class_from_route("google_workspace") == "n8n_action"
    assert _intent_class_from_route("web_search") == "information"
    assert _intent_class_from_route("new_backend_route") == "unknown"


def test_ui_and_presence_both_target_the_main_chat_route_statically() -> None:
    ui = (ROOT / "src" / "components" / "chat.js").read_text(encoding="utf-8")
    presence = (ROOT / "presence" / "instrumented_engine.py").read_text(encoding="utf-8")
    backend = (ROOT / "server" / "routes" / "chat.js").read_text(encoding="utf-8")
    assert "/api/chat" in ui
    assert "/api/chat" in presence
    assert "handleAesterChat" in backend
