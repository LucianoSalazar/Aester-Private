"""Read-only validation of critical Aester configuration and source paths."""

from __future__ import annotations

import json
import time
from pathlib import Path
from typing import Any

try:
    from .orion_common import elapsed_ms, failure_result, issue, project_root, result
except ImportError:
    from orion_common import elapsed_ms, failure_result, issue, project_root, result


def validate_config(config: dict[str, Any]) -> dict[str, Any]:
    started = time.perf_counter()
    root = project_root(config)
    problems = []
    checked = 0
    try:
        for relative in config.get("critical_paths", []):
            path = (root / relative).resolve()
            checked += 1
            try:
                path.relative_to(root)
            except ValueError:
                problems.append(issue(
                    "critico", "La ruta sale del proyecto permitido.", "Configuracion insegura.",
                    str(path), "Corregir orion_config.json.", user_intervention=True,
                ))
                continue
            if not path.is_file():
                problems.append(issue(
                    "critico", "Archivo critico ausente.", "Archivo movido o eliminado.", str(path),
                    "Restaurar desde control de versiones o respaldo.", user_intervention=True,
                ))
                continue
            if path.suffix.lower() == ".json":
                try:
                    with path.open("r", encoding="utf-8") as handle:
                        json.load(handle)
                except (OSError, UnicodeError, json.JSONDecodeError) as exc:
                    problems.append(issue(
                        "critico", f"JSON ilegible: {exc}", "Archivo corrupto o escritura incompleta.",
                        str(path), "Corregir manualmente despues de respaldar.", user_intervention=True,
                    ))
        return result("config_validator", problems, elapsed_ms=elapsed_ms(started), files_checked=checked, read_only=True)
    except Exception as exc:
        return failure_result("config_validator", exc)
