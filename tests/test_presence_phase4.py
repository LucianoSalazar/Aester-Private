from __future__ import annotations

import threading
from pathlib import Path

from desktop_app.voice.audio_capture import AudioCaptureError
from presence.hotword import HotwordService, contains_aester, normalize_phrase


ROOT = Path(__file__).resolve().parents[1]


class FakeCapture:
    def is_available(self):
        return True


class FakeSTT:
    def __init__(self, *_):
        pass

    def is_available(self):
        return True

    def get_status(self):
        return {"faster_whisper": {"available": True}}

    def transcribe_bytes(self, _wav_bytes):
        return "Aester"


class BlockingCapture(FakeCapture):
    def __init__(self):
        self.entered = threading.Event()
        self.cancelled = threading.Event()

    def capture_to_wav_bytes(self, *, cancel_event, **_kwargs):
        self.entered.set()
        cancel_event.wait(1.0)
        if cancel_event.is_set():
            self.cancelled.set()
            raise AudioCaptureError("capture cancelled")
        return b"wav"


def make_service(can_listen=lambda: True) -> HotwordService:
    return HotwordService(
        ROOT,
        can_listen=can_listen,
        audio_capture_factory=FakeCapture,
        stt_factory=FakeSTT,
    )


def test_aester_variants_are_matched_without_broad_substrings() -> None:
    assert normalize_phrase("ÁÉSTER") == "aester"
    assert contains_aester("hola Aester")
    assert contains_aester("Ester")
    assert contains_aester("Aster")
    assert not contains_aester("maestro")
    assert not contains_aester("ruido ambiente")


def test_observed_detection_rate_is_reported_exactly() -> None:
    service = make_service()
    for sample in ("Aester", "ruido", "Éster", "hola", "Aster"):
        service.observe_transcript(sample)
    status = service.status()
    assert status["detections"] == 3
    assert status["windows_observed"] == 5
    assert status["observed_detection_rate"] == 0.6
    assert status["audio_local_only"] is True


def test_openwakeword_is_preferred_only_with_custom_model() -> None:
    service = make_service()
    expected = (
        "openwakeword"
        if service.model_path.is_file() and service.status()["openwakeword_preprocessors_available"]
        else "faster-whisper-local"
    )
    assert service.provider == expected
    assert service.status()["fallback_provider"] == "faster-whisper-local"


def test_openwakeword_error_switches_to_faster_whisper() -> None:
    service = make_service()
    service.provider = "openwakeword"
    service._openwakeword_loop = lambda: (_ for _ in ()).throw(RuntimeError("bad model"))

    def stop_fallback():
        service._stop_event.set()

    service._local_stt_loop = stop_fallback
    service._listen_loop()
    assert service.provider == "faster-whisper-local"
    assert service.fallback_reason == "openwakeword_error:RuntimeError"


def test_pause_cancels_faster_whisper_capture_for_tts_gate() -> None:
    service = make_service()
    service.set_paused(False)
    assert service._capture_cancel_event.is_set() is False
    service.set_paused(True)
    assert service.paused is True
    assert service._capture_cancel_event.is_set() is True


def test_tts_pause_interrupts_an_active_faster_whisper_capture() -> None:
    capture = BlockingCapture()
    service = HotwordService(
        ROOT,
        can_listen=lambda: True,
        audio_capture_factory=lambda: capture,
        stt_factory=FakeSTT,
    )
    service.provider = "faster-whisper-local"
    service.set_paused(False)
    assert service.start() is True
    assert capture.entered.wait(1.0) is True
    service.set_paused(True)
    assert capture.cancelled.wait(1.0) is True
    service.stop()
