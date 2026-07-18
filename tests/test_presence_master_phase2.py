from __future__ import annotations

import os
from pathlib import Path

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")

from PySide6.QtCore import Qt
from PySide6.QtTest import QTest
from PySide6.QtWidgets import QApplication

from aester_presence import PresenceTray
from presence.commands import classify_presence_command
from presence.hotkey import GlobalHotkey
from presence.instrumented_engine import InstrumentedVoiceEngine
from presence.orb_widget import PresenceOrb
from presence.voice_controller import PresenceVoiceController


ROOT = Path(__file__).resolve().parents[1]


class HoldingEngine:
    def __init__(self, *_):
        self.capture_mode = "push_to_talk"
        self.auto_send = True
        self.silence_timeout_ms = 0
        self.max_record_seconds = 0
        self.starts = 0

    def start_push_to_talk(self, _callback):
        self.starts += 1
        return {"success": True}

    def cancel(self, callback=None):
        if callback:
            callback({"type": "state", "state": "idle"})
        return {"success": True}


class FakeStop:
    def stop(self):
        return None


class FakeProcesses:
    def ensure_frontend(self):
        return True


class FakeLogger:
    def info(self, *_args, **_kwargs):
        return None


def test_all_required_lifecycle_phrases_are_local_and_exact() -> None:
    expected = {
        "Aester, silencio": "silence",
        "Aester, deja de escuchar": "mute",
        "Aester, apaga el micrófono": "mute",
        "Aester, escóndete": "hide",
        "Aester, vuelve": "show",
        "Aester, abre Aester": "open_aester",
        "Aester, puedes retirarte": "retire",
        "Aester, retírate": "retire",
        "Aester, desactiva tu inicio automático": "disable_autostart",
    }
    for phrase, name in expected.items():
        command = classify_presence_command(phrase)
        assert command is not None and command.name == name
    assert classify_presence_command("abre Spotify") is None
    assert classify_presence_command("no apagues el micrófono") is None
    assert classify_presence_command("cuéntame sobre el silencio") is None


def test_system_command_bypasses_backend_through_instrumented_official_engine() -> None:
    engine = InstrumentedVoiceEngine(ROOT, "http://127.0.0.1:1")
    events: list[tuple[str, dict]] = []
    engine.set_telemetry_callback(lambda event, data: events.append((event, data)))
    visible, spoken = engine._send_to_chat("Aester, silencio")
    assert visible == spoken
    assert any(event == "presence_command" and data["command"] == "silence" for event, data in events)
    assert any(event == "backend_complete" and data["status"] == 204 for event, data in events)
    assert not any(event == "request_sent" for event, _data in events)


def test_orb_microphone_button_is_distinct_from_main_activation() -> None:
    app = QApplication.instance() or QApplication([])
    orb = PresenceOrb()
    mic_clicks: list[bool] = []
    main_clicks: list[bool] = []
    orb.microphone_toggled.connect(lambda: mic_clicks.append(True))
    orb.activated.connect(lambda: main_clicks.append(True))
    QTest.mouseClick(orb, Qt.MouseButton.LeftButton, pos=orb.microphone_button_rect.center())
    app.processEvents()
    assert mic_clicks == [True]
    assert main_clicks == []
    orb.close()


def test_hotkeys_use_distinct_ids_without_hooks() -> None:
    activate = GlobalHotkey()
    mute = GlobalHotkey(
        virtual_key=GlobalHotkey.VK_M,
        hotkey_id=GlobalHotkey.MUTE_HOTKEY_ID,
        shortcut="Ctrl+Alt+M",
    )
    assert activate.virtual_key == GlobalHotkey.VK_A
    assert mute.virtual_key == GlobalHotkey.VK_M
    assert activate.hotkey_id != mute.hotkey_id
    assert mute.shortcut == "Ctrl+Alt+M"


def test_tray_controls_mirror_the_central_state_machine() -> None:
    app = QApplication.instance() or QApplication([])
    orb = PresenceOrb()
    voice = PresenceVoiceController(
        ROOT, "http://127.0.0.1:9999", orb, engine_factory=HoldingEngine
    )
    tray = PresenceTray(
        app,
        FakeProcesses(),
        orb,
        voice,
        FakeStop(),
        FakeStop(),
        FakeStop(),
        FakeStop(),
        FakeLogger(),
    )
    assert tray.hotword_action.isChecked() is True
    assert tray.mute_action.isChecked() is False
    tray.toggle_microphone()
    app.processEvents()
    assert voice.muted is True
    assert tray.hotword_action.isChecked() is False
    assert tray.mute_action.isChecked() is True
    tray.handle_lifecycle_command("show")
    assert voice.state_machine.snapshot()["orb_visible"] is True
    tray.handle_lifecycle_command("hide")
    assert voice.state_machine.snapshot()["state"] == "ORB_HIDDEN"
    tray.tray.hide()
    orb.close()


def test_continuous_mode_starts_explicitly_and_empty_followup_closes_it() -> None:
    app = QApplication.instance() or QApplication([])
    orb = PresenceOrb()
    voice = PresenceVoiceController(
        ROOT, "http://127.0.0.1:9999", orb, engine_factory=HoldingEngine
    )
    voice.set_continuous_enabled(True)
    app.processEvents()
    assert voice.continuous_enabled is True
    assert voice.engine.starts == 1
    assert voice.engine.max_record_seconds == voice.followup_max_seconds
    voice._handle_event({"type": "transcript", "state": "idle", "text": ""})
    voice._handle_event({"type": "state", "state": "idle"})
    assert voice.state_machine.audio_state.value == "TRANSCRIBING"
    voice._handle_event({"type": "state", "state": "thinking"})
    voice._handle_event({"type": "response", "state": "thinking", "text": ""})
    voice._handle_event({"type": "state", "state": "idle"})
    assert voice.continuous_enabled is False
    assert voice.state_machine.audio_state.value == "IDLE_HOTWORD"
    orb.close()


def test_lifecycle_command_is_applied_even_if_tts_fails() -> None:
    _app = QApplication.instance() or QApplication([])
    orb = PresenceOrb()
    voice = PresenceVoiceController(
        ROOT, "http://127.0.0.1:9999", orb, engine_factory=HoldingEngine
    )
    requested: list[str] = []
    voice.lifecycle_command_requested.connect(requested.append)
    voice._handle_telemetry("presence_command", {"command": "hide"})
    voice._handle_event({"type": "error", "state": "error", "message": "tts unavailable"})
    assert requested == ["hide"]
    assert voice.state_machine.audio_state.value == "IDLE_HOTWORD"
    orb.close()
