"""Fast periodic checks designed to finish within a few seconds."""

from __future__ import annotations

import concurrent.futures
import time
from pathlib import Path
from typing import Any

try:
    from .config_validator import validate_config
    from .extension_checker import check_extensions
    from .log_analyzer import analyze_logs
    from .model_checker import check_models
    from .n8n_monitor import check_n8n
    from .orion_common import elapsed_ms, failure_result, run_with_timeout
    from .orion_reporter import build_report, write_report
    from .performance_monitor import check_performance
    from .router_checker import check_router
    from .voice_health import check_voice
except ImportError:
    from config_validator import validate_config
    from extension_checker import check_extensions
    from log_analyzer import analyze_logs
    from model_checker import check_models
    from n8n_monitor import check_n8n
    from orion_common import elapsed_ms, failure_result, run_with_timeout
    from orion_reporter import build_report, write_report
    from performance_monitor import check_performance
    from router_checker import check_router
    from voice_health import check_voice


def run_light_checks(config: dict[str, Any], *, write: bool = True) -> dict[str, Any]:
    started = time.perf_counter()
    timeout = float(config.get("check_timeout_seconds", 3.0))
    root = Path(config["project_root"])
    light_logs = [
        root / "data" / "aester" / "logs" / name
        for name in ("desktop_backend.err.log", "ollama.log", "performance.log", "security.log", "desktop_app.log")
    ]
    checks = {
        "config_validator": lambda: validate_config(config),
        "extension_checker": lambda: check_extensions(config),
        "log_analyzer": lambda: analyze_logs(config, deep=False, explicit_paths=light_logs),
        "model_checker": lambda: check_models(config),
        "n8n_monitor": lambda: check_n8n(config),
        "performance_monitor": lambda: check_performance(config, scan_processes=False),
        "router_checker": lambda: check_router(config, include_test=False),
        "voice_health": lambda: check_voice(config),
    }
    modules = []
    executor = concurrent.futures.ThreadPoolExecutor(max_workers=len(checks), thread_name_prefix="orion-light")
    futures = {
        name: executor.submit(run_with_timeout, name, function, timeout)
        for name, function in checks.items()
    }
    for name, future in futures.items():
        try:
            modules.append(future.result(timeout=timeout + 0.5))
        except Exception as exc:
            modules.append(failure_result(name, exc))
    executor.shutdown(wait=False, cancel_futures=True)
    report = build_report("liviana", modules, elapsed_ms=elapsed_ms(started), target_ms=3000)
    if write:
        report["paths"] = write_report(report, Path(config["_orion_dir"]) / "reports")
    return report
