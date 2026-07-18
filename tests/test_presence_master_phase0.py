from __future__ import annotations

import json
from pathlib import Path

from presence.latency import LatencyJsonlStore, LatencyTrace, summarize
from presence.voice_controller import PresenceVoiceController


def test_latency_schema_is_complete_and_contains_no_transcript(tmp_path: Path) -> None:
    trace = LatencyTrace("hotword", turn_id="turn-safe")
    trace.mark("recording_start_ts", 1000)
    trace.mark("recording_end_ts", 1800)
    trace.mark("transcript_char_len", 24)
    trace.mark("returned_to_idle_ts", 2500)
    record = trace.finalize()
    required = {
        "turn_id", "trigger_type", "hotword_detected_ts", "recording_start_ts",
        "last_voice_activity_ts", "silence_detected_ts", "recording_end_ts",
        "transcription_start_ts", "transcription_end_ts", "audio_duration_ms",
        "transcription_duration_ms", "transcript_char_len", "intent_start_ts",
        "intent_end_ts", "intent_classified", "request_sent_ts",
        "backend_response_status", "first_token_ts", "response_complete_ts",
        "action_name", "action_start_ts", "action_end_ts", "n8n_status_code",
        "tts_engine", "tts_start_ts", "first_audio_chunk_ts", "tts_complete_ts",
        "returned_to_idle_ts", "errors",
    }
    assert required <= set(record)
    assert "transcript" not in record

    store = LatencyJsonlStore(tmp_path, max_bytes=1024, backups=2)
    store.append(record)
    saved = json.loads(store.path.read_text(encoding="utf-8"))
    assert saved["turn_id"] == "turn-safe"
    store.clear()
    assert not store.path.exists()


def test_latency_summary_reports_average_median_and_p95() -> None:
    result = summarize([100, 200, 300, 400, 1000])
    assert result["average"] == 400
    assert result["median"] == 300
    assert result["p95"] == 1000


def test_voice_controller_writes_one_redacted_jsonl_record_per_turn(tmp_path: Path) -> None:
    class Orb:
        def set_microphone_active(self, _value):
            pass

        def set_state(self, _value):
            pass

    class Engine:
        def __init__(self, *_):
            self.capture_mode = "push_to_talk"
            self.auto_send = False
            self.silence_timeout_ms = 0
            self.telemetry = None

        def set_telemetry_callback(self, callback):
            self.telemetry = callback

        def start_push_to_talk(self, callback):
            self.telemetry("recording_start", {"timestamp": 1000})
            self.telemetry("recording_complete", {"timestamp": 1800, "audio_duration_ms": 800})
            self.telemetry("transcription_start", {"timestamp": 1800})
            self.telemetry("transcription_complete", {"timestamp": 2000, "transcript_char_len": 18})
            callback({"type": "transcript", "state": "idle", "text": "contenido privado"})
            self.telemetry("request_sent", {"timestamp": 2010})
            self.telemetry("backend_complete", {"timestamp": 2300, "status": 200})
            callback({"type": "response", "state": "thinking", "text": "respuesta privada"})
            self.telemetry("tts_start", {"timestamp": 2310, "tts_engine": "test"})
            self.telemetry("first_audio", {"timestamp": 2400})
            self.telemetry("tts_complete", {"timestamp": 2600})
            callback({"type": "state", "state": "idle"})
            return {"success": True}

        def cancel(self, callback=None):
            return {"success": True}

    controller = PresenceVoiceController(
        tmp_path,
        "http://127.0.0.1:9999",
        Orb(),
        engine_factory=Engine,
    )
    assert controller.activate("hotkey")["success"] is True
    lines = controller.latency_store.path.read_text(encoding="utf-8").splitlines()
    assert len(lines) == 1
    record = json.loads(lines[0])
    assert record["trigger_type"] == "hotkey"
    assert record["backend_response_status"] == 200
    assert record["transcript_char_len"] == len("contenido privado")
    assert "contenido privado" not in lines[0]
    assert "respuesta privada" not in lines[0]
