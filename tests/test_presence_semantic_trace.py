from __future__ import annotations

import io
import wave
from types import SimpleNamespace

from presence.instrumented_engine import CaptureProbe, InstrumentedVoiceEngine
from presence.latency import LatencyTrace
from presence.semantic import normalize_command_text, semantic_text_fields, split_wake_prefix


def test_wakeword_prefix_is_removed_only_at_start() -> None:
    assert normalize_command_text("Aester, abre Spotify") == "abre Spotify"
    assert normalize_command_text("Esther abre Chrome") == "abre Chrome"
    assert normalize_command_text("Estelabre YouTube") == "abre YouTube"
    assert normalize_command_text("Asterable Gmail") == "abre Gmail"
    assert normalize_command_text("Oye a Ester abre calendario") == "abre calendario"
    assert split_wake_prefix("Este archivo")[1] is False
    assert normalize_command_text("cuéntame sobre Aester") == "cuéntame sobre Aester"


def test_trace_hides_literal_content_by_default() -> None:
    trace = LatencyTrace("hotword", content_logging=False)
    fields = semantic_text_fields("transcript", "Aester, abre Spotify", include_content=False)
    for key, value in fields.items():
        trace.mark(key, value)
    row = trace.finalize()
    assert "transcript" not in row
    assert row["transcript_content_logged"] is False
    assert len(row["transcript_sha256"]) == 64


def test_trace_can_store_explicit_test_transcript_and_normalized_text() -> None:
    trace = LatencyTrace("click", content_logging=True)
    fields = semantic_text_fields("transcript", "Aster abre YouTube", include_content=True)
    for key, value in fields.items():
        trace.mark(key, value)
    row = trace.finalize()
    assert row["transcript"] == "Aster abre YouTube"
    assert row["transcript_normalized"] == "abre YouTube"
    assert row["transcript_content_logged"] is True


def _wav(payload: bytes) -> bytes:
    output = io.BytesIO()
    with wave.open(output, "wb") as handle:
        handle.setnchannels(1)
        handle.setsampwidth(2)
        handle.setframerate(16000)
        handle.writeframes(payload)
    return output.getvalue()


def test_command_preroll_is_merged_in_memory_without_format_change() -> None:
    first = _wav(b"\x01\x00" * 1600)
    second = _wav(b"\x02\x00" * 800)
    merged = CaptureProbe._merge_wav(first, second)
    with wave.open(io.BytesIO(merged), "rb") as handle:
        assert handle.getframerate() == 16000
        assert handle.getnframes() == 2400


def test_hotword_candidate_without_wake_prefix_never_reaches_backend() -> None:
    events = []
    engine = InstrumentedVoiceEngine.__new__(InstrumentedVoiceEngine)
    engine._active_trigger_type = "hotword"
    engine.capture = SimpleNamespace(last_preroll_used=True)
    engine._telemetry_callback = lambda event, data: events.append((event, data))
    assert engine._send_to_chat("Este archivo") == ("", "")
    assert events[-1][0] == "hotword_verification_failed"
