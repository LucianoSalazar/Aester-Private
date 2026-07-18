from __future__ import annotations

import json
import os
import statistics
import time
from datetime import datetime, timezone
from pathlib import Path

import psutil
from PySide6.QtWidgets import QApplication

from presence.orb_widget import PresenceOrb


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def tree_metrics(process: psutil.Process) -> tuple[float, float]:
    processes = [process]
    try:
        processes.extend(process.children(recursive=True))
    except (psutil.Error, OSError):
        pass
    rss = 0
    cpu = 0.0
    for item in processes:
        try:
            rss += item.memory_info().rss
            cpu += item.cpu_percent(None)
        except (psutil.Error, OSError):
            continue
    return rss / (1024 * 1024), cpu


def run_soak_test(
    duration_seconds: float,
    report_path: Path,
    sample_interval: float = 30.0,
    logger=None,
) -> dict:
    os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
    app = QApplication.instance() or QApplication([])
    orb = PresenceOrb(logger)
    states = list(orb.available_states)
    process = psutil.Process(os.getpid())
    process.cpu_percent(None)
    started_at = utc_now()
    started = time.monotonic()
    next_sample = started
    next_state = started
    samples: list[dict] = []
    state_index = 0

    while True:
        now = time.monotonic()
        elapsed = now - started
        if elapsed >= duration_seconds:
            break
        if now >= next_state:
            orb.set_state(states[state_index % len(states)])
            state_index += 1
            next_state = now + 5.0
        app.processEvents()
        if now >= next_sample:
            rss_mb, cpu_percent = tree_metrics(process)
            samples.append(
                {
                    "elapsed_seconds": round(elapsed, 3),
                    "rss_mb": round(rss_mb, 3),
                    "cpu_percent": round(cpu_percent, 3),
                }
            )
            next_sample = now + sample_interval
        time.sleep(0.05)

    observed = time.monotonic() - started
    orb.close()
    rss_values = [sample["rss_mb"] for sample in samples] or [0.0]
    cpu_values = [sample["cpu_percent"] for sample in samples] or [0.0]
    report = {
        "started_at_utc": started_at,
        "finished_at_utc": utc_now(),
        "duration_requested_seconds": duration_seconds,
        "duration_observed_seconds": round(observed, 3),
        "sample_interval_seconds": sample_interval,
        "sample_count": len(samples),
        "rss_mb": {
            "min": round(min(rss_values), 3),
            "max": round(max(rss_values), 3),
            "average": round(statistics.fmean(rss_values), 3),
        },
        "cpu_percent": {
            "min": round(min(cpu_values), 3),
            "max": round(max(cpu_values), 3),
            "average": round(statistics.fmean(cpu_values), 3),
        },
        "states_exercised": states,
        "passed": observed >= duration_seconds * 0.999,
        "samples": samples,
    }
    report_path.parent.mkdir(parents=True, exist_ok=True)
    report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    if logger:
        logger.info(
            "soak.completed passed=%s duration=%.3f rss_avg=%.3f rss_max=%.3f cpu_avg=%.3f cpu_max=%.3f report=%s",
            report["passed"],
            observed,
            report["rss_mb"]["average"],
            report["rss_mb"]["max"],
            report["cpu_percent"]["average"],
            report["cpu_percent"]["max"],
            report_path,
        )
    return report
