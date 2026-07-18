from __future__ import annotations

import json
import sys
from datetime import datetime, timezone
from pathlib import Path

import psutil
import requests


ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from presence.runtime import (
    BACKEND_PORT,
    FRONTEND_PORT,
    ProcessManager,
    backend_is_healthy,
    build_logger,
    port_is_open,
    wait_for_port_close,
)
from presence.watchdog import BackendWatchdog


def http_ok(url: str, timeout: float = 5) -> bool:
    try:
        return requests.get(url, timeout=timeout).status_code < 500
    except requests.RequestException:
        return False


def process_identity(process: psutil.Process) -> dict[str, object]:
    command = " ".join(process.cmdline()).replace("\\", "/").lower()
    cwd = Path(process.cwd()).resolve()
    owns_port = any(
        connection.laddr and connection.laddr.port == BACKEND_PORT
        for connection in process.net_connections(kind="inet")
    )
    return {
        "pid": process.pid,
        "cwd_matches_project": cwd == ROOT.resolve(),
        "command_is_backend": "server/index.js" in command,
        "owns_backend_port": owns_port,
    }


def run() -> dict[str, object]:
    logger = build_logger(ROOT)
    manager = ProcessManager(ROOT, logger)
    backend_ready, frontend_ready = manager.start_all()
    before = manager._owned_backend_process()
    if not backend_ready or not frontend_ready or before is None:
        raise RuntimeError("No fue posible preparar backend/frontend verificados")
    before_identity = process_identity(before)
    if not all(
        before_identity[key]
        for key in ("cwd_matches_project", "command_is_backend", "owns_backend_port")
    ):
        raise RuntimeError("El proceso del backend no pertenece inequívocamente al proyecto")

    frontend_before = next(
        (
            process
            for process in psutil.process_iter(["pid", "cmdline", "cwd"])
            if "vite" in " ".join(process.info.get("cmdline") or []).lower()
            and Path(process.info.get("cwd") or "").resolve() == ROOT.resolve()
        ),
        None,
    )
    frontend_pid_before = frontend_before.pid if frontend_before else 0

    before.terminate()
    before.wait(timeout=8)
    port_closed = wait_for_port_close(BACKEND_PORT, 8)
    watchdog = BackendWatchdog(
        check_fn=backend_is_healthy,
        restart_fn=manager.restart_backend,
        logger=logger,
        interval_seconds=30,
        max_retries=3,
        base_backoff_seconds=0.5,
        restart_cooldown_seconds=2,
    )
    recovered = watchdog.check_once()
    after = manager._owned_backend_process()
    after_identity = process_identity(after) if after else {}

    frontend_after = next(
        (
            process
            for process in psutil.process_iter(["pid", "cmdline", "cwd"])
            if "vite" in " ".join(process.info.get("cmdline") or []).lower()
            and Path(process.info.get("cwd") or "").resolve() == ROOT.resolve()
        ),
        None,
    )
    frontend_pid_after = frontend_after.pid if frontend_after else 0
    ui_survived = (
        frontend_pid_before > 0
        and frontend_pid_after == frontend_pid_before
        and port_is_open(FRONTEND_PORT)
        and http_ok("http://127.0.0.1:8001")
    )

    busy_restarts: list[bool] = []
    busy_watchdog = BackendWatchdog(
        check_fn=lambda: False,
        restart_fn=lambda: busy_restarts.append(True) or True,
        busy_fn=lambda: True,
        restart_cooldown_seconds=60,
    )
    busy_deferred = busy_watchdog.check_once() and not busy_restarts

    report = {
        "test": "presence_watchdog_real_backend_recovery",
        "completed_at": datetime.now(timezone.utc).isoformat(),
        "before": before_identity,
        "controlled_backend_termination": {
            "terminated_verified_pid": before_identity["pid"],
            "port_closed": port_closed,
        },
        "recovery": {
            "watchdog_recovered": recovered,
            "restart_calls": watchdog.restarts,
            "new_pid": after_identity.get("pid"),
            "pid_changed": after_identity.get("pid") != before_identity["pid"],
            "backend_http_ok": backend_is_healthy(timeout=5),
            "identity": after_identity,
        },
        "frontend": {
            "pid_before": frontend_pid_before,
            "pid_after": frontend_pid_after,
            "same_process": frontend_pid_before == frontend_pid_after and frontend_pid_before > 0,
            "http_ok": http_ok("http://127.0.0.1:8001"),
            "survived_backend_restart": ui_survived,
        },
        "legitimate_busy_turn": {
            "restart_deferred": busy_deferred,
            "restart_calls": busy_watchdog.restarts,
        },
        "unrelated_processes_terminated": 0,
    }
    report["passed"] = bool(
        port_closed
        and recovered
        and report["recovery"]["pid_changed"]
        and report["recovery"]["backend_http_ok"]
        and all(
            after_identity.get(key) is True
            for key in ("cwd_matches_project", "command_is_backend", "owns_backend_port")
        )
        and ui_survived
        and busy_deferred
    )
    destination = ROOT / "runtime" / "presence_watchdog_validation.json"
    destination.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    return report


if __name__ == "__main__":
    result = run()
    print(json.dumps(result, ensure_ascii=False))
    raise SystemExit(0 if result["passed"] else 1)
