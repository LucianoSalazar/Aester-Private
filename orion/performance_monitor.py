"""Lightweight CPU/RAM monitoring with optional psutil enhancement."""

from __future__ import annotations

import os
import time
from typing import Any

try:
    from .orion_common import elapsed_ms, failure_result, issue, result
except ImportError:
    from orion_common import elapsed_ms, failure_result, issue, result


def _self_rss_mb() -> float:
    try:
        import psutil  # already an Aester dependency; never installed by Orion
        return psutil.Process(os.getpid()).memory_info().rss / 1024 / 1024
    except (ImportError, OSError):
        try:
            import resource
            usage = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
            return usage / 1024 if os.name != "nt" else usage / 1024 / 1024
        except ImportError:
            return 0.0


def check_performance(config: dict[str, Any], *, scan_processes: bool = True) -> dict[str, Any]:
    started = time.perf_counter()
    problems = []
    processes = []
    self_rss = _self_rss_mb()
    try:
        if self_rss >= float(config.get("orion_ram_warning_mb", 100)):
            problems.append(issue(
                "atencion", f"Orion usa {self_rss:.1f} MB RAM.",
                "Un chequeo o reporte esta reteniendo demasiados datos.", "Orion",
                "Reducir colas y limites de lectura.", user_intervention=True,
            ))
        try:
            import psutil
            if not scan_processes:
                return result(
                    "performance_monitor", problems, elapsed_ms=elapsed_ms(started),
                    orion_pid=os.getpid(), orion_rss_mb=round(self_rss, 2), processes=[],
                    process_scan_deferred=True,
                )
            ram_limit = float(config.get("process_ram_warning_mb", 2048))
            cpu_limit = float(config.get("cpu_warning_percent", 90))
            for process in psutil.process_iter(["pid", "name", "cmdline", "memory_info", "cpu_percent"]):
                try:
                    info = process.info
                    command = " ".join(info.get("cmdline") or []).lower()
                    name = str(info.get("name") or "").lower()
                    if not any(token in command or token in name for token in ("aester", "ollama", "server/index.js", "vite")):
                        continue
                    rss = (info.get("memory_info").rss if info.get("memory_info") else 0) / 1024 / 1024
                    cpu = float(info.get("cpu_percent") or 0)
                    processes.append({"pid": info.get("pid"), "name": info.get("name"), "rss_mb": round(rss, 1), "cpu_percent": cpu})
                    if rss >= ram_limit or cpu >= cpu_limit:
                        problems.append(issue(
                            "atencion", f"PID {info.get('pid')}: RAM={rss:.1f} MB CPU={cpu:.1f}%.",
                            "Proceso pesado o potencialmente atascado.", str(info.get("name")),
                            "Observar varios ciclos antes de finalizar procesos.", user_intervention=True,
                        ))
                except (psutil.NoSuchProcess, psutil.AccessDenied, OSError):
                    continue
        except ImportError:
            problems.append(issue(
                "info", "psutil no disponible; solo se midio el proceso Orion.",
                "Dependencia opcional ausente.", "performance_monitor",
                "No instalar automaticamente; Orion sigue operativo con medicion reducida.",
            ))
        return result(
            "performance_monitor", problems, elapsed_ms=elapsed_ms(started),
            orion_pid=os.getpid(), orion_rss_mb=round(self_rss, 2), processes=processes,
        )
    except Exception as exc:
        return failure_result("performance_monitor", exc)
