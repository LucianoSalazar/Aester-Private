from __future__ import annotations

import os
import sys
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

import pytest

from desktop_app.voice.audio_capture import AudioCapture, AudioCaptureError
from presence.instrumented_engine import InstrumentedVoiceEngine


ROOT = Path(__file__).resolve().parents[1]


class FakeStream:
    def __init__(self):
        self.reads = 0

    def read(self, _size, exception_on_overflow=False):
        self.reads += 1
        return b"\x00\x00" * 1024

    def stop_stream(self):
        return None

    def close(self):
        return None


class FakeAudio:
    def __init__(self):
        self.stream = FakeStream()

    def get_device_count(self):
        return 1

    def get_device_info_by_index(self, index):
        return {"index": index, "name": "Test Mic", "maxInputChannels": 1, "defaultSampleRate": 16000}

    def get_sample_size(self, _format):
        return 2

    def open(self, **_kwargs):
        return self.stream

    def terminate(self):
        return None


class FakePyAudioModule:
    paInt16 = 8

    def __init__(self):
        self.instances: list[FakeAudio] = []

    def PyAudio(self):
        audio = FakeAudio()
        self.instances.append(audio)
        return audio


def test_audio_device_inventory_is_reused_between_status_and_capture() -> None:
    module = FakePyAudioModule()
    with patch.dict(sys.modules, {"pyaudio": module}):
        capture = AudioCapture()
        first = capture.list_input_devices()
        second = capture.list_input_devices()
    assert first == second
    assert len(module.instances) == 1


def test_initial_silence_stops_well_before_maximum_command_window() -> None:
    module = FakePyAudioModule()
    with patch.dict(sys.modules, {"pyaudio": module}):
        capture = AudioCapture()
        capture.initial_silence_timeout_ms = 1000
        with pytest.raises(AudioCaptureError, match="no voice detected"):
            capture.capture_to_wav_bytes(max_seconds=14, silence_timeout_ms=850)
    reads = module.instances[-1].stream.reads
    assert 14 <= reads <= 17
    assert reads < int((16000 / 1024) * 14)


def test_presence_uses_local_tts_and_fast_beam_without_changing_model() -> None:
    engine = InstrumentedVoiceEngine(ROOT, "http://127.0.0.1:9999")
    assert engine.tts.provider == "pyttsx3"
    assert engine.stt.faster_whisper.beam_size == 1
    assert engine.stt.faster_whisper.model_name == os.environ.get("AESTER_WHISPER_MODEL", "base")


def test_presence_reuses_one_http_session_for_multiple_turns() -> None:
    engine = InstrumentedVoiceEngine(ROOT, "http://127.0.0.1:9999")
    engine.set_turn_context("turn-test", "click")
    calls = []

    class Response:
        ok = True

        def json(self):
            return {"text": "Listo", "spokenResponse": "Listo"}

    def post(*args, **kwargs):
        calls.append((args, kwargs))
        return Response()

    engine._http_session.post = post
    assert engine._send_to_chat("primera") == ("Listo", "Listo")
    assert engine._send_to_chat("segunda") == ("Listo", "Listo")
    assert len(calls) == 2
    assert all(call[1]["timeout"] == 35 for call in calls)
    assert all(call[1]["json"]["voiceMode"] is True for call in calls)
    assert all(call[1]["json"]["brainMode"] == "fast" for call in calls)
    assert all(call[1]["json"]["turn_id"] == "turn-test" for call in calls)
    assert all(call[1]["json"]["request_id"] == "turn-test" for call in calls)
