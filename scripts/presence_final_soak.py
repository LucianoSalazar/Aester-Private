from __future__ import annotations

import argparse
import ctypes
import json
import math
import os
import statistics
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import psutil
import requests
from PySide6.QtWidgets import QApplication

from presence.hotword import HotwordService
from presence.orb_widget import PresenceOrb
from presence.runtime import BACKEND_URL, build_logger
from presence.state_machine import PresenceState, PresenceStateMachine
from presence.voice_controller import PresenceVoiceController


SERVICE_URLS = {
    "backend": "http://127.0.0.1:9999/api/status",
    "frontend": "http://127.0.0.1:8001",
    "n8n": "http://127.0.0.1:5678/healthz",
    "ollama": "http://127.0.0.1:11434/api/tags",
}
AUDIO_SUFFIXES = {".wav", ".mp3", ".flac", ".m4a", ".ogg", ".webm"}
ES_CONTINUOUS = 0x80000000
ES_SYSTEM_REQUIRED = 0x00000001


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def prevent_sleep(active: bool) -> None:
    if os.name != "nt":
        return
    flags = ES_CONTINUOUS | ES_SYSTEM_REQUIRED if active else ES_CONTINUOUS
    ctypes.windll.kernel32.SetThreadExecutionState(flags)


def audio_inventory() -> set[str]:
    inventory: set[str] = set()
    for relative in ("runtime", "tmp", "data/aester"):
        base = ROOT / relative
        if not base.exists():
            continue
        for path in base.rglob("*"):
            try:
                if path.is_file() and path.suffix.lower() in AUDIO_SUFFIXES:
                    inventory.add(str(path.resolve()).casefold())
            except OSError:
                continue
    return inventory


def file_offset(path: Path) -> int:
    try:
        return path.stat().st_size
    except OSError:
        return 0


def appended_text(path: Path, offset: int) -> str:
    try:
        with path.open("rb") as handle:
            handle.seek(min(offset, path.stat().st_size))
            return handle.read().decode("utf-8", errors="replace")
    except OSError:
        return ""


def process_tree_metrics(process: psutil.Process) -> tuple[float, float]:
    members = [process]
    try:
        members.extend(process.children(recursive=True))
    except (psutil.Error, OSError):
        pass
    rss_bytes = 0
    cpu_percent = 0.0
    for member in members:
        try:
            rss_bytes += member.memory_info().rss
            cpu_percent += member.cpu_percent(None)
        except (psutil.Error, OSError):
            continue
    return rss_bytes / (1024 * 1024), cpu_percent


def service_probe(session: requests.Session) -> dict[str, bool]:
    result: dict[str, bool] = {}
    for name, url in SERVICE_URLS.items():
        try:
            result[name] = session.get(url, timeout=3).status_code < 500
        except requests.RequestException:
            result[name] = False
    return result


def slope_per_hour(samples: list[dict[str, Any]], warmup_seconds: float) -> float:
    points = [
        (float(sample["elapsed_seconds"]), float(sample["rss_mb"]))
        for sample in samples
        if float(sample["elapsed_seconds"]) >= warmup_seconds
    ]
    if len(points) < 2:
        return 0.0
    x_mean = statistics.fmean(point[0] for point in points)
    y_mean = statistics.fmean(point[1] for point in points)
    denominator = sum((x - x_mean) ** 2 for x, _ in points)
    if denominator <= 0:
        return 0.0
    slope_per_second = sum((x - x_mean) * (y - y_mean) for x, y in points) / denominator
    return slope_per_second * 3600


def run(duration_seconds: float, sample_seconds: float, output: Path) -> dict[str, Any]:
    app = QApplication.instance() or QApplication([])
    logger = build_logger(ROOT)
    orb = PresenceOrb(logger)
    machine = PresenceStateMachine(logger)
    voice = PresenceVoiceController(ROOT, BACKEND_URL, orb, logger, state_machine=machine)
    hotword = HotwordService(ROOT, logger, can_listen=machine.hotword_allowed)
    session = requests.Session()
    counters = {
        "unsolicited_activations": 0,
        "free_form_transcriptions": 0,
        "backend_responses": 0,
        "voice_errors": 0,
        "actions_observed": 0,
    }

    def activate() -> None:
        counters["unsolicited_activations"] += 1
        voice.activate_from_hotword()

    def observe(payload: dict[str, Any]) -> None:
        event_type = str(payload.get("type") or "")
        if event_type == "transcript":
            counters["free_form_transcriptions"] += 1
        elif event_type == "response":
            counters["backend_responses"] += 1
        elif event_type == "error":
            counters["voice_errors"] += 1
        elif event_type == "action":
            counters["actions_observed"] += 1

    hotword.activated.connect(activate)
    voice.event_received.connect(observe)
    machine.changed.connect(lambda snapshot: hotword.set_paused(not bool(snapshot.get("hotword_allowed"))))

    stt_debug = ROOT / "data" / "aester" / "logs" / "voice_stt_debug.log"
    presence_log = ROOT / "logs" / "presence" / "aester_presence.log"
    stt_offset = file_offset(stt_debug)
    presence_offset = file_offset(presence_log)
    audio_before = audio_inventory()
    process = psutil.Process(os.getpid())
    process.cpu_percent(None)

    sample_target = max(1, int(math.ceil(duration_seconds / sample_seconds)))
    samples: list[dict[str, Any]] = []
    service_failures = {name: 0 for name in SERVICE_URLS}
    max_sample_lag = 0.0
    started_at = utc_now()
    started_monotonic = time.monotonic()
    hotword_started = False
    fatal_error = ""
    prevent_sleep(True)
    try:
        hotword_started = hotword.start()
        machine.transition(PresenceState.IDLE_HOTWORD, "final_soak")
        hotword.set_paused(not machine.hotword_allowed())
        for index in range(sample_target):
            target = started_monotonic + index * sample_seconds
            while True:
                app.processEvents()
                remaining = target - time.monotonic()
                if remaining <= 0:
                    break
                time.sleep(min(0.05, remaining))
            observed_at = time.monotonic()
            elapsed = observed_at - started_monotonic
            max_sample_lag = max(max_sample_lag, max(0.0, observed_at - target))
            rss_mb, cpu_percent = process_tree_metrics(process)
            services = service_probe(session)
            for name, healthy in services.items():
                if not healthy:
                    service_failures[name] += 1
            samples.append(
                {
                    "index": index,
                    "scheduled_seconds": round(index * sample_seconds, 3),
                    "elapsed_seconds": round(elapsed, 3),
                    "rss_mb": round(rss_mb, 3),
                    "cpu_percent": round(cpu_percent, 3),
                    "state": machine.audio_state.value,
                    "hotword_windows": hotword.windows_observed,
                    "hotword_detections": hotword.detections,
                    "services": services,
                }
            )
            if index == 0 or (index + 1) % max(1, int(300 / sample_seconds)) == 0:
                print(
                    json.dumps(
                        {
                            "progress_seconds": round(elapsed, 1),
                            "samples": len(samples),
                            "target_samples": sample_target,
                            "rss_mb": round(rss_mb, 1),
                            "activations": counters["unsolicited_activations"],
                            "hotword_windows": hotword.windows_observed,
                        },
                        ensure_ascii=False,
                    ),
                    flush=True,
                )
        deadline = started_monotonic + duration_seconds
        while time.monotonic() < deadline:
            app.processEvents()
            time.sleep(min(0.05, max(0.0, deadline - time.monotonic())))
    except Exception as exc:
        fatal_error = f"{type(exc).__name__}: {str(exc)[:180]}"
    finally:
        hotword.stop()
        voice.cancel()
        app.processEvents()
        orb.close()
        session.close()
        prevent_sleep(False)

    observed_duration = time.monotonic() - started_monotonic
    stt_new = appended_text(stt_debug, stt_offset)
    presence_new = appended_text(presence_log, presence_offset)
    transcript_log_lines = sum(
        1
        for line in stt_new.splitlines()
        if '"text_preview"' in line or '"event": "stt.transcribe_done"' in line
    )
    hotword_runtime_errors = sum(
        1 for line in presence_new.splitlines() if "hotword.vosk_error" in line or "hotword.openwakeword_error" in line
    )
    audio_after = audio_inventory()
    new_audio_files = audio_after - audio_before
    rss_values = [float(sample["rss_mb"]) for sample in samples] or [0.0]
    cpu_values = [float(sample["cpu_percent"]) for sample in samples] or [0.0]
    warmup_seconds = min(600.0, duration_seconds * 0.2)
    stabilized_slope = slope_per_hour(samples, warmup_seconds)
    final_status = hotword.status()
    state_counts: dict[str, int] = {}
    for sample in samples:
        state = str(sample["state"])
        state_counts[state] = state_counts.get(state, 0) + 1

    checks = {
        "duration_complete": observed_duration >= duration_seconds * 0.999,
        "sample_count_exact": len(samples) == sample_target,
        "hotword_started": hotword_started,
        "continuous_mode_default_off": voice.continuous_enabled is False,
        "no_unsolicited_activation": counters["unsolicited_activations"] == 0,
        "no_free_form_transcription": counters["free_form_transcriptions"] == 0,
        "no_backend_response_without_activation": counters["backend_responses"] == 0,
        "no_action_without_activation": counters["actions_observed"] == 0,
        "no_voice_errors": counters["voice_errors"] == 0,
        "no_hotword_runtime_errors": hotword_runtime_errors == 0,
        "no_transcript_content_in_debug_log": transcript_log_lines == 0,
        "no_new_persisted_audio": len(new_audio_files) == 0,
        "all_services_healthy": all(value == 0 for value in service_failures.values()),
        "stabilized_memory_slope_below_10_mb_per_hour": stabilized_slope < 10.0,
        "no_fatal_error": not fatal_error,
    }
    report = {
        "test": "presence_final_ambient_and_service_soak",
        "started_at": started_at,
        "completed_at": utc_now(),
        "duration_requested_seconds": duration_seconds,
        "duration_observed_seconds": round(observed_duration, 3),
        "sample_interval_seconds": sample_seconds,
        "sample_target": sample_target,
        "sample_count": len(samples),
        "max_sample_lag_seconds": round(max_sample_lag, 3),
        "conditions": {
            "environment": "uncontrolled_room_ambient_microphone",
            "intended_wakeword_utterances": 0,
            "sleep_prevention_active_during_test": True,
            "audio_local_only": True,
            "audio_persisted_by_test": False,
            "transcript_content_persisted_by_test": False,
        },
        "hotword": {
            **final_status,
            "rejected_wakeword_candidates": hotword.false_positives,
            "runtime_errors": hotword_runtime_errors,
        },
        "counters": counters,
        "continuous_default": voice.continuous_enabled,
        "state_sample_counts": state_counts,
        "service_failures": service_failures,
        "rss_mb": {
            "min": round(min(rss_values), 3),
            "max": round(max(rss_values), 3),
            "average": round(statistics.fmean(rss_values), 3),
            "first": round(rss_values[0], 3),
            "last": round(rss_values[-1], 3),
            "stabilized_slope_mb_per_hour": round(stabilized_slope, 3),
            "slope_warmup_seconds": warmup_seconds,
        },
        "cpu_percent": {
            "min": round(min(cpu_values), 3),
            "max": round(max(cpu_values), 3),
            "average": round(statistics.fmean(cpu_values), 3),
        },
        "free_form_transcript_log_lines": transcript_log_lines,
        "new_persisted_audio_file_count": len(new_audio_files),
        "fatal_error": fatal_error or None,
        "checks": checks,
        "passed": all(checks.values()),
        "samples": samples,
    }
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(
        json.dumps(
            {
                "completed": True,
                "passed": report["passed"],
                "duration": report["duration_observed_seconds"],
                "samples": report["sample_count"],
                "rss_mb": report["rss_mb"],
                "cpu_percent": report["cpu_percent"],
                "counters": counters,
                "service_failures": service_failures,
                "checks": checks,
            },
            ensure_ascii=False,
        ),
        flush=True,
    )
    return report


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--duration", type=float, default=7200.0)
    parser.add_argument("--sample", type=float, default=40.0)
    parser.add_argument(
        "--output",
        type=Path,
        default=ROOT / "runtime" / "presence_final_soak_2h.json",
    )
    args = parser.parse_args()
    duration = max(1.0, args.duration)
    sample = max(0.5, min(args.sample, duration))
    report = run(duration, sample, args.output)
    return 0 if report["passed"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
