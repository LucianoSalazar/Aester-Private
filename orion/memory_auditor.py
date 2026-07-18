"""Read-only structural validation for legacy and seven-layer memory stores."""

from __future__ import annotations

import json
import time
from pathlib import Path
from typing import Any

try:
    from .orion_common import elapsed_ms, failure_result, issue, project_root, result
except ImportError:
    from orion_common import elapsed_ms, failure_result, issue, project_root, result

MEMORY_TYPES = {"profile", "preference", "project", "episode", "tool_state", "safety_rule", "knowledge"}


def _validate_file(path: Path, problems: list[dict[str, Any]], *, validate_layer_types: bool) -> tuple[int, int]:
    records = invalid = 0
    if path.suffix.lower() == ".jsonl":
        with path.open("r", encoding="utf-8", errors="replace") as handle:
            for number, line in enumerate(handle, 1):
                if not line.strip():
                    continue
                records += 1
                try:
                    json.loads(line)
                except json.JSONDecodeError as exc:
                    invalid += 1
                    problems.append(issue(
                        "atencion", f"JSONL invalido en linea {number}: {exc.msg}",
                        "Linea truncada o escritura interrumpida.", str(path),
                        "Respaldar y reparar manualmente; Orion no modifica memoria.", user_intervention=True,
                    ))
                    break
        return records, invalid
    with path.open("r", encoding="utf-8") as handle:
        data = json.load(handle)
    candidates = data.get("records", data.get("items", [])) if isinstance(data, dict) else data
    if isinstance(candidates, list):
        records = len(candidates)
        if validate_layer_types:
            for item in candidates:
                if isinstance(item, dict) and "type" in item and item["type"] not in MEMORY_TYPES:
                    invalid += 1
    if invalid:
        problems.append(issue(
            "atencion", f"{invalid} registros usan tipos fuera de las siete capas.",
            "Datos antiguos o esquema incompatible.", str(path),
            "Revisar manualmente; no migrar desde Orion.", user_intervention=True,
        ))
    return records, invalid


def audit_memory(config: dict[str, Any]) -> dict[str, Any]:
    started = time.perf_counter()
    root = project_root(config)
    problems = []
    files = records = invalid = 0
    try:
        for relative in config.get("memory_paths", []):
            directory = root / relative
            if not directory.exists():
                if relative.replace("\\", "/").endswith("memory_base"):
                    problems.append(issue(
                        "info", "data/aester/memory_base aun no existe.",
                        "El almacenamiento de siete capas se crea de forma diferida.", str(directory),
                        "No hacer nada hasta que Aester inicialice el modulo.",
                    ))
                    continue
                problems.append(issue(
                    "critico", "Directorio de memoria ausente.", "Ruta eliminada o configuracion incorrecta.",
                    str(directory), "Restaurar desde un respaldo verificado.", user_intervention=True,
                ))
                continue
            for path in directory.rglob("*"):
                if not path.is_file() or path.suffix.lower() not in {".json", ".jsonl"}:
                    continue
                files += 1
                try:
                    validate_types = relative.replace("\\", "/").endswith("memory_base")
                    found, bad = _validate_file(path, problems, validate_layer_types=validate_types)
                    records += found
                    invalid += bad
                except (OSError, UnicodeError, json.JSONDecodeError) as exc:
                    invalid += 1
                    problems.append(issue(
                        "critico", f"No se puede leer como JSON: {exc}",
                        "Archivo corrupto, incompleto o sin permisos.", str(path),
                        "Restaurar o corregir manualmente tras crear respaldo.", user_intervention=True,
                    ))
        return result(
            "memory_auditor", problems, elapsed_ms=elapsed_ms(started),
            files_checked=files, records_seen=records, invalid_items=invalid, read_only=True,
        )
    except Exception as exc:
        return failure_result("memory_auditor", exc)
