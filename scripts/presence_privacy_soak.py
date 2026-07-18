from __future__ import annotations

import argparse
import json
import os
import statistics
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import psutil
from PySide6.QtWidgets import QApplication

from presence.hotword import HotwordService
from presence.orb_widget import PresenceOrb
from presence.runtime import BACKEND_URL, build_logger
from presence.state_machine import PresenceState, PresenceStateMachine
from presence.voice_controller import PresenceVoiceController


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def run(duration_seconds: float, sample_seconds: float, output: Path) -> dict:
    app = QApplication.instance() or QApplication([])
    logger = build_logger(ROOT)
    orb = PresenceOrb(logger)
    machine = PresenceStateMachine(logger)
    voice = PresenceVoiceController(
        ROOT, BACKEND_URL, orb, logger, state_machine=machine
    )
    hotword = HotwordService(ROOT, logger, can_listen=machine.hotword_allowed)
    counters = {
        "unsolicited_activations": 0,
        "free_form_transcriptions": 0,
        "backend_responses": 0,
        "voice_errors": 0,
    }

    def activate() -> None:
        counters["unsolicited_activations"] += 1
        voice.activate_from_hotword()

    def observe(payload: dict) -> None:
        event_type = str(payload.get("type") or "")
        if event_type == "transcript":
            counters["free_form_transcriptions"] += 1
        elif event_type == "response":
            counters["backend_responses"] += 1
        elif event_type == "error":
            counters["voice_errors"] += 1

    hotword.activated.connect(activate)
    voice.event_received.connect(observe)
    machine.changed.connect(
        lambda snapshot: hotword.set_paused(not bool(snapshot.get("hotword_allowed")))
    )

    debug_log = ROOT / "data" / "aester" / "logs" / "voice_stt_debug.log"
    debug_start = debug_log.stat().st_size if debug_log.exists() else 0
    started_at = utc_now()
    started = hotword.start()
    machine.transition(PresenceState.IDLE_HOTWORD, "privacy_soak")
    hotword.set_paused(not machine.hotword_allowed())

    process = psutil.Process()
    process.cpu_percent(None)
    samples: list[dict] = []
    deadline = time.monotonic() + duration_seconds
    next_sample = time.monotonic()
    try:
        while time.monotonic() < deadline:
            app.processEvents()
            now = time.monotonic()
            if now >= next_sample:
                memory_mb = process.memory_info().rss / (1024 * 1024)
                samples.append(
                    {
                        "elapsed_seconds": round(duration_seconds - max(0.0, deadline - now), 3),
                        "cpu_percent": round(process.cpu_percent(None), 3),
                        "memory_mb": round(memory_mb, 3),
                        "state": machine.audio_state.value,
                        "hotword_detections": hotword.detections,
                    }
                )
                next_sample = now + sample_seconds
            time.sleep(0.02)
    finally:
        hotword.stop()
        voice.cancel()
        app.processEvents()
        orb.close()

    new_debug = ""
    if debug_log.exists():
        with debug_log.open("rb") as handle:
            handle.seek(min(debug_start, debug_log.stat().st_size))
            new_debug = handle.read().decode("utf-8", errors="replace")
    transcript_log_lines = sum(
        1
        for line in new_debug.splitlines()
        if '"text_preview"' in line or '"event": "stt.transcribe_done"' in line
    )
    cpu_values = [sample["cpu_percent"] for sample in samples]
    memory_values = [sample["memory_mb"] for sample in samples]
    status = hotword.status()
    passed = bool(
        started
        and status.get("free_form_transcription") is False
        and not voice.continuous_enabled
        and counters["unsolicited_activations"] == 0
        and counters["free_form_transcriptions"] == 0
        and counters["backend_responses"] == 0
        and transcript_log_lines == 0
    )
    report = {
        "test": "presence_privacy_ambient_microphone",
        "started_at": started_at,
        "completed_at": utc_now(),
        "duration_seconds": round(duration_seconds, 3),
        "sample_interval_seconds": sample_seconds,
        "conditions": {
            "environment": "uncontrolled_room_ambient_microphone",
            "intended_wakeword_utterances": 0,
            "audio_persisted": False,
            "transcript_content_persisted_by_test": False,
            "backend": BACKEND_URL,
        },
        "hotword_started": started,
        "hotword_status": status,
        "continuous_default": voice.continuous_enabled,
        **counters,
        "free_form_transcript_log_lines": transcript_log_lines,
        "samples": len(samples),
        "cpu_percent": {
            "average": round(statistics.fmean(cpu_values), 3) if cpu_values else 0.0,
            "max": round(max(cpu_values), 3) if cpu_values else 0.0,
        },
        "memory_mb": {
            "average": round(statistics.fmean(memory_values), 3) if memory_values else 0.0,
            "min": round(min(memory_values), 3) if memory_values else 0.0,
            "max": round(max(memory_values), 3) if memory_values else 0.0,
        },
        "passed": passed,
    }
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    return report


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--duration", type=float, default=900.0)
    parser.add_argument("--sample", type=float, default=5.0)
    parser.add_argument(
        "--output", type=Path, default=ROOT / "runtime" / "presence_privacy_15m.json"
    )
    args = parser.parse_args()
    report = run(max(1.0, args.duration), max(0.5, args.sample), args.output)
    print(json.dumps(report, ensure_ascii=False))
    return 0 if report["passed"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
