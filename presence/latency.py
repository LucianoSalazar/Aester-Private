from __future__ import annotations

import json
import os
import statistics
import threading
import time
import uuid
from pathlib import Path
from typing import Any


TIMESTAMP_FIELDS = (
    "hotword_detected_ts",
    "recording_start_ts",
    "last_voice_activity_ts",
    "silence_detected_ts",
    "recording_end_ts",
    "transcription_start_ts",
    "transcription_end_ts",
    "intent_start_ts",
    "intent_end_ts",
    "request_sent_ts",
    "first_token_ts",
    "response_complete_ts",
    "action_start_ts",
    "action_end_ts",
    "tts_start_ts",
    "first_audio_chunk_ts",
    "tts_complete_ts",
    "returned_to_idle_ts",
)


def timestamp_ms() -> float:
    return round(time.time_ns() / 1_000_000, 3)


class LatencyTrace:
    def __init__(
        self,
        trigger_type: str,
        turn_id: str | None = None,
        *,
        content_logging: bool = False,
    ) -> None:
        trigger = trigger_type if trigger_type in {"hotword", "click", "hotkey", "continuous"} else "click"
        self.data: dict[str, Any] = {
            "turn_id": turn_id or str(uuid.uuid4()),
            "trigger_type": trigger,
            **{field: 0 for field in TIMESTAMP_FIELDS},
            "audio_duration_ms": 0,
            "audio_preroll_ms": 0,
            "audio_rms_mean": 0,
            "audio_rms_peak": 0,
            "audio_device": {},
            "transcription_duration_ms": 0,
            "transcript_char_len": 0,
            "transcript_sha256": "",
            "transcript_content_logged": False,
            "stt_provider": "",
            "stt_confidence": None,
            "stt_language": "",
            "stt_language_probability": None,
            "endpoint": "",
            "model_selected": "",
            "model_provider": "",
            "route_kind": "unknown",
            "intent_classified": "unknown",
            "intent_confidence": None,
            "backend_response_status": None,
            "action_name": None,
            "action_parameter_keys": [],
            "action_registry": "",
            "handler_invoked": "",
            "execution_ok": None,
            "execution_state": "",
            "n8n_status_code": None,
            "final_response_char_len": 0,
            "final_response_sha256": "",
            "final_response_content_logged": False,
            "tts_engine": None,
            "final_state": "",
            "microphone_ready_for_next_turn": False,
            "errors": [],
        }
        if content_logging:
            self.data.update(
                transcript="",
                transcript_normalized="",
                final_response="",
            )
        if trigger == "hotword":
            self.data["hotword_detected_ts"] = timestamp_ms()

    @property
    def turn_id(self) -> str:
        return str(self.data["turn_id"])

    def mark(self, field: str, value: Any | None = None) -> None:
        if field not in self.data:
            return
        self.data[field] = timestamp_ms() if value is None and field.endswith("_ts") else value

    def add_error(self, error: str) -> None:
        clean = str(error or "error").replace("\n", " ")[:180]
        if clean and clean not in self.data["errors"]:
            self.data["errors"].append(clean)

    def finalize(self) -> dict[str, Any]:
        if not self.data["returned_to_idle_ts"]:
            self.data["returned_to_idle_ts"] = timestamp_ms()
        start = self.data["recording_start_ts"] or self.data["request_sent_ts"]
        end = self.data["returned_to_idle_ts"]
        self.data["total_duration_ms"] = round(end - start, 3) if start and end else 0
        if self.data["transcription_start_ts"] and self.data["transcription_end_ts"]:
            self.data["transcription_duration_ms"] = round(
                self.data["transcription_end_ts"] - self.data["transcription_start_ts"], 3
            )
        return dict(self.data)


class LatencyJsonlStore:
    def __init__(
        self,
        root: Path,
        max_bytes: int = 5 * 1024 * 1024,
        backups: int = 3,
    ) -> None:
        self.path = Path(root) / "logs" / "presence" / "latency.jsonl"
        self.max_bytes = max_bytes
        self.backups = backups
        self._lock = threading.Lock()

    def append(self, trace: LatencyTrace | dict[str, Any]) -> dict[str, Any]:
        record = trace.finalize() if isinstance(trace, LatencyTrace) else dict(trace)
        payload = json.dumps(record, ensure_ascii=False, separators=(",", ":")) + "\n"
        with self._lock:
            self.path.parent.mkdir(parents=True, exist_ok=True)
            self._rotate_if_needed(len(payload.encode("utf-8")))
            with self.path.open("a", encoding="utf-8", newline="") as handle:
                handle.write(payload)
        return record

    def clear(self) -> None:
        with self._lock:
            for index in range(self.backups, 0, -1):
                candidate = self.path.with_name(f"{self.path.name}.{index}")
                candidate.unlink(missing_ok=True)
            self.path.unlink(missing_ok=True)

    def _rotate_if_needed(self, incoming_bytes: int) -> None:
        current = self.path.stat().st_size if self.path.exists() else 0
        if current + incoming_bytes <= self.max_bytes:
            return
        oldest = self.path.with_name(f"{self.path.name}.{self.backups}")
        oldest.unlink(missing_ok=True)
        for index in range(self.backups - 1, 0, -1):
            source = self.path.with_name(f"{self.path.name}.{index}")
            if source.exists():
                source.replace(self.path.with_name(f"{self.path.name}.{index + 1}"))
        if self.path.exists():
            self.path.replace(self.path.with_name(f"{self.path.name}.1"))


def percentile(values: list[float], fraction: float) -> float:
    if not values:
        return 0.0
    ordered = sorted(values)
    position = max(0, min(len(ordered) - 1, int(round((len(ordered) - 1) * fraction))))
    return round(float(ordered[position]), 3)


def summarize(values: list[float]) -> dict[str, float]:
    clean = [float(value) for value in values if value is not None]
    if not clean:
        return {"average": 0.0, "median": 0.0, "p95": 0.0, "min": 0.0, "max": 0.0}
    return {
        "average": round(statistics.fmean(clean), 3),
        "median": round(statistics.median(clean), 3),
        "p95": percentile(clean, 0.95),
        "min": round(min(clean), 3),
        "max": round(max(clean), 3),
    }
