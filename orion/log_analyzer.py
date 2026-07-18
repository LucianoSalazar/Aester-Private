"""Bounded-tail log analysis; never loads entire logs during a light check."""

from __future__ import annotations

import re
import time
from pathlib import Path
from typing import Any, Iterable

try:
    from .orion_common import elapsed_ms, failure_result, issue, project_root, result, tail_lines
except ImportError:
    from orion_common import elapsed_ms, failure_result, issue, project_root, result, tail_lines

CRITICAL_RE = re.compile(r"\b(fatal|panic|uncaught|unhandled|out of memory|eaddrinuse|segmentation fault)\b", re.I)
ERROR_RE = re.compile(r"\b(error|exception|traceback|timeout|failed)\b", re.I)


def _iter_logs(paths: Iterable[Path], deep: bool) -> Iterable[Path]:
    for directory in paths:
        if not directory.exists():
            continue
        iterator = directory.rglob("*") if deep else directory.glob("*")
        for path in iterator:
            if path.is_file() and path.suffix.lower() in {".log", ".jsonl"}:
                yield path


def analyze_logs(
    config: dict[str, Any], *, deep: bool = False, explicit_paths: list[str | Path] | None = None,
) -> dict[str, Any]:
    started = time.perf_counter()
    root = project_root(config)
    problems = []
    checked = matches = 0
    warning_bytes = float(config.get("log_size_warning_mb", 1.0)) * 1024 * 1024
    critical_bytes = float(config.get("log_size_critical_mb", 25.0)) * 1024 * 1024
    max_lines = int(config.get("log_tail_lines", 250))
    try:
        if explicit_paths is not None:
            logs = [Path(path) for path in explicit_paths]
        else:
            directories = [root / relative for relative in config.get("log_paths", [])]
            logs = list(_iter_logs(directories, deep))
        for path in logs:
            if not path.exists() or not path.is_file():
                continue
            checked += 1
            conflict_area = bool(re.search(r"n8n|telegram|gmail|calendar|google", str(path), re.I))
            size = path.stat().st_size
            if size >= critical_bytes:
                problems.append(issue(
                    "critico", f"Log sin rotacion: {size / 1024 / 1024:.1f} MB.",
                    "Crecimiento append-only sostenido.", str(path),
                    "Definir rotacion fuera de Orion; no truncar automaticamente.", user_intervention=True,
                    conflict_in_progress=conflict_area,
                ))
            elif size >= warning_bytes:
                problems.append(issue(
                    "atencion", f"Log sin rotacion: {size / 1024 / 1024:.1f} MB.",
                    "Crecimiento append-only sostenido.", str(path),
                    "Planificar rotacion; Orion no elimina ni trunca logs.", user_intervention=True,
                    conflict_in_progress=conflict_area,
                ))
            lines = tail_lines(path, max_lines=max_lines)
            critical = [line[-500:] for line in lines if CRITICAL_RE.search(line)]
            errors = [line[-500:] for line in lines if ERROR_RE.search(line)]
            matches += len(critical) + len(errors)
            if critical:
                problems.append(issue(
                    "critico", f"{len(critical)} eventos criticos recientes; muestra: {critical[-1]}",
                    "Fallo no controlado detectado en la cola del log.", str(path),
                    "Revisar el contexto completo y el proceso afectado.", user_intervention=True,
                    conflict_in_progress=conflict_area,
                ))
            elif len(errors) >= 5:
                problems.append(issue(
                    "atencion", f"{len(errors)} errores/timeouts en las ultimas {max_lines} lineas.",
                    "Fallo repetitivo o servicio lento.", str(path),
                    "Correlacionar timestamps antes de intervenir.", user_intervention=True,
                    conflict_in_progress=conflict_area,
                ))
        return result(
            "log_analyzer", problems, elapsed_ms=elapsed_ms(started),
            files_checked=checked, matched_lines=matches, bounded_tail=True,
        )
    except Exception as exc:
        return failure_result("log_analyzer", exc)
