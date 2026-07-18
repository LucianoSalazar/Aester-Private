"""Measure CPU/RAM for complete visual scenarios, never for one state alone."""

from __future__ import annotations

import argparse
import json
import os
import platform
import statistics
import sys
import time
from pathlib import Path

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import psutil
from PySide6 import __version__ as pyside_version
from PySide6.QtCore import QPoint
from PySide6.QtWidgets import QApplication

from constellation.debug_panel import PrototypeWindow
from constellation.desktop import FloatingPresenceWindow
from constellation.model import PerformanceMode
from constellation.states import STATE_ORDER


def percentile(values: list[float], fraction: float) -> float:
    ordered = sorted(values)
    if not ordered:
        return 0.0
    return ordered[min(len(ordered) - 1, round((len(ordered) - 1) * fraction))]


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--seconds", type=float, default=20.0)
    parser.add_argument("--scenario", choices=("presence", "lab"), default="presence")
    parser.add_argument("--mode", choices=tuple(mode.value for mode in PerformanceMode), default=PerformanceMode.BALANCED.value)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    duration = max(5.0, args.seconds)
    mode = PerformanceMode(args.mode)
    output = args.output or ROOT / "artifacts" / f"performance-{args.scenario}-{mode.value}.json"

    app = QApplication.instance() or QApplication([])
    if args.scenario == "lab":
        target = PrototypeWindow()
        target.preview.set_mode(mode)
        target.companion.set_mode(mode)
        target.show()
        target.companion.show()
        set_state = target.set_state
        set_audio = lambda value: (target.preview.set_audio_level(value), target.companion.set_audio_level(value))
        frames = lambda: {
            "central": target.preview.frames_rendered,
            "companion": target.companion.frames_rendered,
        }
        scope = "laboratorio completo + compañera"
    else:
        target = FloatingPresenceWindow()
        target.set_mode(mode)
        target.show()
        set_state = target.set_state
        set_audio = target.set_audio_level
        frames = lambda: {"companion": target.frames_rendered}
        scope = "compañera Presence completa (render, 15 estados, interacción y movimiento)"
        target.motion.animate_to(QPoint(max(20, target.x() - 180), max(20, target.y() - 110)))
    app.processEvents()

    process = psutil.Process()
    baseline_rss = process.memory_info().rss
    process.cpu_percent(None)
    cpu_samples: list[float] = []
    rss_samples: list[int] = []
    state_changes = 0
    start = time.perf_counter()
    next_sample = start + 0.5
    next_state = start + 0.9
    state_index = 0
    while time.perf_counter() - start < duration:
        app.processEvents()
        now = time.perf_counter()
        if now >= next_state:
            state_index = (state_index + 1) % len(STATE_ORDER)
            set_state(STATE_ORDER[state_index])
            set_audio(0.24 + (state_index % 7) * 0.10)
            state_changes += 1
            next_state += 0.9
        if now >= next_sample:
            cpu_samples.append(process.cpu_percent(None))
            rss_samples.append(process.memory_info().rss)
            next_sample += 0.5
        time.sleep(0.004)

    elapsed = time.perf_counter() - start
    rendered = frames()
    target.close()
    app.processEvents()
    peak_rss = max(rss_samples, default=baseline_rss)
    logical_cpus = psutil.cpu_count(logical=True) or 1
    cpu_average = statistics.fmean(cpu_samples) if cpu_samples else 0.0
    cpu_p95 = percentile(cpu_samples, 0.95)
    cpu_maximum = max(cpu_samples, default=0.0)
    result = {
        "scope": scope,
        "mode": mode.value,
        "states_covered": list(STATE_ORDER),
        "isolation": "sin backend, frontend, audio, hotword, watchdog ni system tray",
        "platform": platform.platform(),
        "python": platform.python_version(),
        "pyside": pyside_version,
        "qt_platform": os.environ.get("QT_QPA_PLATFORM", "native"),
        "duration_seconds": round(elapsed, 3),
        "samples": len(cpu_samples),
        "state_changes": state_changes,
        "logical_cpus": logical_cpus,
        "cpu_percent_note": "psutil de proceso: 100% equivale a un CPU lógico completo",
        "cpu_percent": {
            "average": round(cpu_average, 3),
            "p95": round(cpu_p95, 3),
            "maximum": round(cpu_maximum, 3),
        },
        "cpu_percent_total_capacity_estimate": {
            "average": round(cpu_average / logical_cpus, 3),
            "p95": round(cpu_p95 / logical_cpus, 3),
            "maximum": round(cpu_maximum / logical_cpus, 3),
        },
        "rss_mib": {
            "baseline": round(baseline_rss / 1048576, 3),
            "average": round(statistics.fmean(rss_samples) / 1048576, 3) if rss_samples else 0.0,
            "peak": round(peak_rss / 1048576, 3),
            "delta_peak": round((peak_rss - baseline_rss) / 1048576, 3),
        },
        "frames_rendered": rendered,
        "combined_fps": round(sum(rendered.values()) / elapsed, 2),
        "threads_end": process.num_threads(),
    }
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
