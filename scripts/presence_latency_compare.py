from __future__ import annotations

import argparse
import json
import os
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from desktop_app.voice.audio_capture import AudioCapture
from desktop_app.voice.tts_provider import TTSProvider
from presence.instrumented_engine import TtsProbe
from presence.latency import summarize


def percent(before: float, after: float) -> float | None:
    if before <= 0:
        return None
    return round(((before - after) / before) * 100, 3)


def values(report: dict, kind: str, field: str = "duration_ms") -> list[float]:
    return [
        float(record.get(field) or 0)
        for record in report["records"]
        if record.get("kind") == kind and record.get(field) is not None
    ]


def stage(before_values: list[float], after_values: list[float]) -> dict:
    before = summarize(before_values)
    after = summarize(after_values)
    return {
        "before_ms": before,
        "after_ms": after,
        "improvement_percent": {
            key: percent(before[key], after[key]) for key in ("average", "median", "p95")
        },
    }


def tts_first_audio_test(samples: int) -> dict:
    os.environ["AESTER_TTS_PROVIDER"] = os.environ.get(
        "AESTER_PRESENCE_TTS_PROVIDER", "pyttsx3"
    )
    current: dict[str, float] = {}
    first_audio_ms: list[float] = []
    total_ms: list[float] = []

    def telemetry(event: str, data: dict) -> None:
        if event in {"tts_start", "first_audio", "tts_complete"}:
            current[event] = float(data.get("timestamp") or 0)

    probe = TtsProbe(TTSProvider(), telemetry)
    for index in range(samples):
        current.clear()
        started = time.perf_counter_ns() / 1_000_000
        probe.speak(f"Prueba {index + 1}.")
        ended = time.perf_counter_ns() / 1_000_000
        tts_start = current.get("tts_start", started)
        if current.get("first_audio"):
            first_audio_ms.append(current["first_audio"] - tts_start)
        total_ms.append(current.get("tts_complete", ended) - tts_start)
    return {
        "provider": probe._engine_name,
        "samples": samples,
        "first_audio_ms": summarize(first_audio_ms),
        "total_ms": summarize(total_ms),
        "first_audio_samples_ms": [round(value, 3) for value in first_audio_ms],
        "total_samples_ms": [round(value, 3) for value in total_ms],
        "first_audio_observed": len(first_audio_ms) == samples,
        "success": len(first_audio_ms) == samples,
    }


def run(with_audio: bool) -> dict:
    before = json.loads((ROOT / "runtime" / "presence_latency_baseline.json").read_text(encoding="utf-8"))
    after = json.loads((ROOT / "runtime" / "presence_latency_after.json").read_text(encoding="utf-8"))
    tts_measurement = tts_first_audio_test(3) if with_audio else {"skipped": True}
    before_stt = values(before, "hotword_cycle", "stt_duration_ms")
    after_stt = values(after, "hotword_cycle", "stt_duration_ms")
    comparison = {
        "vad_and_initial_silence": stage(values(before, "silence"), values(after, "silence")),
        "stt_all": stage(before_stt, after_stt),
        "stt_cold": stage(before_stt[:1], after_stt[:1]),
        "stt_warm": stage(before_stt[1:], after_stt[1:]),
        "backend_hotword": stage(
            values(before, "hotword_cycle", "backend_duration_ms"),
            values(after, "hotword_cycle", "backend_duration_ms"),
        ),
        "conversation_backend": stage(values(before, "conversation"), values(after, "conversation")),
        "local_action": stage(values(before, "local_action"), values(after, "local_action")),
        "n8n_action": stage(values(before, "n8n_action"), values(after, "n8n_action")),
        "tts_total": stage(
            values(before, "tts"),
            tts_measurement.get("total_samples_ms", values(after, "tts")),
        ),
        "hotword_stt_backend_total": stage(values(before, "hotword_cycle"), values(after, "hotword_cycle")),
    }
    capture = AudioCapture()
    started = time.perf_counter_ns()
    capture.list_input_devices()
    first_inventory_ms = (time.perf_counter_ns() - started) / 1_000_000
    started = time.perf_counter_ns()
    capture.list_input_devices()
    cached_inventory_ms = (time.perf_counter_ns() - started) / 1_000_000
    report = {
        "schema_version": 1,
        "before": "runtime/presence_latency_baseline.json",
        "after": "runtime/presence_latency_after.json",
        "same_models": True,
        "presence_voice_policy": {"voiceMode": True, "brainMode": "fast"},
        "device_inventory_ms": {
            "first": round(first_inventory_ms, 3),
            "cached": round(cached_inventory_ms, 3),
            "improvement_percent": percent(first_inventory_ms, cached_inventory_ms),
        },
        "comparison": comparison,
        "tts_first_audio": tts_measurement,
        "known_limits": [
            "Ollama tuvo dos fallbacks/timeout en la batería final; se conservan en los promedios.",
            "La línea base Edge TTS no produjo primer audio, por lo que no existe percentil antes para ese campo.",
        ],
    }
    destination = ROOT / "runtime" / "presence_latency_comparison.json"
    destination.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--with-audio", action="store_true")
    args = parser.parse_args()
    result = run(args.with_audio)
    print(json.dumps(result, ensure_ascii=False))
    raise SystemExit(0 if result["tts_first_audio"].get("success", True) else 1)
