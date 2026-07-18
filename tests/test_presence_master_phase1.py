from __future__ import annotations

import os
from pathlib import Path

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")

from PySide6.QtWidgets import QApplication

from presence.hotword import HotwordService
from presence.orb_widget import PresenceOrb
from presence.state_machine import PresenceState, PresenceStateMachine
from presence.voice_controller import PresenceVoiceController


ROOT = Path(__file__).resolve().parents[1]


class HoldingEngine:
    def __init__(self, *_):
        self.capture_mode = "conversation_loop"
        self.auto_send = False
        self.silence_timeout_ms = 9999
        self.max_record_seconds = 99
        self.starts = 0

    def start_push_to_talk(self, _callback):
        self.starts += 1
        return {"success": True}

    def cancel(self, callback=None):
        if callback:
            callback({"type": "state", "state": "idle"})
        return {"success": True}


class FakeCapture:
    def is_available(self):
        return True


def make_controller():
    app = QApplication.instance() or QApplication([])
    orb = PresenceOrb()
    machine = PresenceStateMachine()
    controller = PresenceVoiceController(
        ROOT,
        "http://127.0.0.1:9999",
        orb,
        engine_factory=HoldingEngine,
        state_machine=machine,
    )
    return app, orb, machine, controller


def test_state_machine_is_the_single_hotword_and_mute_gate() -> None:
    machine = PresenceStateMachine()
    machine.transition(PresenceState.IDLE_HOTWORD, "test")
    assert machine.hotword_allowed() is True
    machine.transition(PresenceState.SPEAKING, "test_tts")
    assert machine.hotword_allowed() is False
    machine.set_muted(True, "test_mute")
    assert machine.state == PresenceState.MIC_MUTED
    assert machine.hotword_allowed() is False
    machine.set_muted(False, "test_unmute")
    assert machine.state == PresenceState.IDLE_HOTWORD


def test_duplicate_activation_is_rejected_before_engine_start() -> None:
    _app, orb, machine, controller = make_controller()
    assert controller.activate_from_click()["success"] is True
    rejected = controller.activate_from_hotword()
    assert rejected["success"] is False
    assert controller.engine.starts == 1
    assert machine.audio_state == PresenceState.LISTENING_COMMAND
    controller.cancel()
    orb.close()


def test_privacy_defaults_are_one_shot_and_bounded() -> None:
    _app, orb, _machine, controller = make_controller()
    assert controller.continuous_enabled is False
    assert controller.engine.capture_mode == "push_to_talk"
    assert controller.engine.auto_send is True
    assert 700 <= controller.command_silence_ms <= 900
    assert 12 <= controller.command_max_seconds <= 15
    assert 8 <= controller.followup_max_seconds <= 10
    assert 20 <= controller.continuous_inactivity_seconds <= 30
    assert 400 <= controller.post_tts_cooldown_ms <= 700
    orb.close()


def test_hotword_prefers_custom_model_and_keeps_faster_whisper_as_fallback() -> None:
    service = HotwordService(ROOT, audio_capture_factory=FakeCapture)
    assert service.provider in {"openwakeword", "faster-whisper-local", "vosk-keyword"}
    assert service.status()["fallback_provider"] in {"faster-whisper-local", "vosk-keyword"}
    if service.model_path.is_file() and service.status()["openwakeword_preprocessors_available"]:
        assert service.provider == "openwakeword"
        assert service.status()["free_form_transcription"] is False
    assert 1.0 <= service.debounce_seconds <= 2.0


def test_vosk_requires_one_high_confidence_final_keyword() -> None:
    service = HotwordService(ROOT, audio_capture_factory=FakeCapture)
    exact = {
        "text": "ester",
        "result": [{"word": "ester", "conf": 1.0, "start": 0.2, "end": 0.65}],
    }
    common_phrase_collision = {
        "text": "ester ester",
        "result": [
            {"word": "ester", "conf": 0.999, "start": 0.2, "end": 0.55},
            {"word": "ester", "conf": 1.0, "start": 0.56, "end": 0.9},
        ],
    }
    low_confidence = {
        "text": "ester",
        "result": [{"word": "ester", "conf": 0.91, "start": 0.2, "end": 0.65}],
    }
    assert service._vosk_final_is_wakeword(exact) is True
    assert service._vosk_final_is_wakeword(common_phrase_collision) is False
    assert service._vosk_final_is_wakeword(low_confidence) is False


def test_speaking_state_closes_hotword_gate() -> None:
    _app, orb, machine, controller = make_controller()
    controller._handle_event({"type": "state", "state": "speaking"})
    assert controller.is_speaking is True
    assert machine.hotword_allowed() is False
    controller._handle_event({"type": "state", "state": "idle"})
    assert controller.is_speaking is False
    assert machine.hotword_allowed() is True
    orb.close()
