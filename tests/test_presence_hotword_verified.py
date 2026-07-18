from __future__ import annotations

import os
from collections import deque
from pathlib import Path

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")

from PySide6.QtCore import QObject, Signal
from PySide6.QtWidgets import QApplication

from desktop_app.voice.stt_provider import FasterWhisperSTTProvider
from presence.hotkey import GlobalHotkey
from presence.hotword import HotwordService, contains_verified_activation, contains_verified_hotword
from presence.state_machine import PresenceState, PresenceStateMachine
from presence.voice_controller import PresenceVoiceController


ROOT = Path(__file__).resolve().parents[1]


class FakeCapture:
    def is_available(self):
        return True


class FakeSTT:
    def __init__(self, transcript: str):
        self.transcript = transcript
        self.calls = 0
        self.last_wav_bytes = b""

    def get_status(self):
        return {"faster_whisper": {"available": True}}

    def transcribe_bytes(self, wav_bytes):
        self.calls += 1
        self.last_wav_bytes = wav_bytes
        return self.transcript


def make_service(monkeypatch, transcript: str) -> tuple[HotwordService, FakeSTT]:
    monkeypatch.setenv("AESTER_HOTWORD_MODE", "verified")
    stt = FakeSTT(transcript)
    service = HotwordService(
        ROOT,
        can_listen=lambda: True,
        audio_capture_factory=FakeCapture,
        stt_factory=lambda _root: stt,
    )
    service.set_paused(False)
    return service, stt


def test_verified_detects_activation_phrase(monkeypatch) -> None:
    service, _stt = make_service(monkeypatch, "Aester, te necesito, abre Spotify")
    activations: list[bool] = []
    service.activated.connect(lambda: activations.append(True))
    assert service._handle_openwakeword_candidate(b"short-wav", 0.98) is True
    assert activations == [True]
    assert service.take_command_preroll() == b"short-wav"


def test_verified_candidate_uses_postroll_only_for_whisper_verification(monkeypatch) -> None:
    service, stt = make_service(monkeypatch, "Aester, te necesito")
    verification_window = b"wake-plus-activation-suffix"
    wake_preroll = b"wake-only-preroll"
    assert service._handle_openwakeword_candidate(
        verification_window,
        0.98,
        command_preroll=wake_preroll,
    ) is True
    assert stt.last_wav_bytes == verification_window
    assert service.take_command_preroll() == wake_preroll


class FakeOpenWakeWordStream:
    def __init__(self) -> None:
        self.calls = 0

    def read(self, frame_samples, *, exception_on_overflow):
        assert frame_samples == 1280
        assert exception_on_overflow is False
        self.calls += 1
        return bytes([self.calls]) * (frame_samples * 2)


def test_verified_activation_collects_post_detection_audio_without_growing_window(
    monkeypatch,
) -> None:
    service, _stt = make_service(monkeypatch, "Aester, te necesito")
    stream = FakeOpenWakeWordStream()
    frames = deque([b"p" * (1280 * 2) for _ in range(24)], maxlen=24)

    captured = service._capture_openwakeword_verification_postroll(stream, frames)

    assert captured == stream.calls
    assert captured > 0
    assert len(frames) == 24
    assert frames[-1] == bytes([stream.calls]) * (1280 * 2)


def test_phrase_without_aester_is_rejected() -> None:
    assert contains_verified_hotword("abre Spotify por favor") is False


def test_aester_without_activation_phrase_is_rejected() -> None:
    assert contains_verified_activation("Aester, abre Spotify", "Aester, te necesito") is False
    assert contains_verified_activation("Aester, te necesito, abre Spotify", "Aester, te necesito") is True


def test_false_openwakeword_candidate_never_activates(monkeypatch) -> None:
    service, _stt = make_service(monkeypatch, "ruido ambiente")
    activations: list[bool] = []
    service.activated.connect(lambda: activations.append(True))
    assert service._handle_openwakeword_candidate(b"short-wav", 0.99) is False
    assert activations == []
    assert service.take_command_preroll() == b""
    assert service.verification_rejections == 1


class ManualOrb(QObject):
    activated = Signal()

    def set_microphone_active(self, _value):
        pass

    def set_state(self, _value):
        pass


class HoldingEngine:
    def __init__(self, *_):
        self.capture_mode = "push_to_talk"
        self.auto_send = True
        self.silence_timeout_ms = 800
        self.max_record_seconds = 15
        self.starts = 0

    def start_push_to_talk(self, _callback):
        self.starts += 1
        return {"success": True}

    def cancel(self, _callback=None):
        return {"success": True}


def manual_controller() -> tuple[ManualOrb, PresenceVoiceController]:
    QApplication.instance() or QApplication([])
    orb = ManualOrb()
    controller = PresenceVoiceController(
        ROOT,
        "http://127.0.0.1:9999",
        orb,
        engine_factory=HoldingEngine,
        state_machine=PresenceStateMachine(),
    )
    return orb, controller


def test_ctrl_alt_a_activation_remains_available() -> None:
    _orb, controller = manual_controller()
    hotkey = GlobalHotkey()
    hotkey.activated.connect(controller.activate_from_hotkey)
    assert hotkey.shortcut == "Ctrl+Alt+A"
    hotkey.activated.emit()
    assert controller.engine.starts == 1
    assert controller.state_machine.audio_state == PresenceState.LISTENING_COMMAND


def test_orb_click_activation_remains_available() -> None:
    orb, controller = manual_controller()
    orb.activated.connect(controller.activate_from_click)
    orb.activated.emit()
    assert controller.engine.starts == 1
    assert controller.state_machine.audio_state == PresenceState.LISTENING_COMMAND


def test_verified_candidate_cannot_activate_during_tts(monkeypatch) -> None:
    service, stt = make_service(monkeypatch, "Aester")
    activations: list[bool] = []
    service.activated.connect(lambda: activations.append(True))
    service.set_paused(True)
    assert service._handle_openwakeword_candidate(b"short-wav", 0.99) is False
    assert stt.calls == 0
    assert activations == []


def test_faster_whisper_confirmation_deletes_temporary_audio(monkeypatch) -> None:
    monkeypatch.setenv("AESTER_WHISPER_PRELOAD", "0")
    provider = FasterWhisperSTTProvider()
    observed: list[Path] = []

    def fake_transcribe(path: Path, *, partial: bool = False) -> str:
        assert partial is False
        observed.append(Path(path))
        assert Path(path).is_file()
        return "Aester"

    monkeypatch.setattr(provider, "transcribe_file", fake_transcribe)
    assert provider.transcribe_bytes(b"temporary-audio") == "Aester"
    assert len(observed) == 1
    assert observed[0].exists() is False
