"""Shared, dependency-free primitives used by Orion modules."""

from __future__ import annotations

import json
import os
import queue
import socket
import threading
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable

ORION_DIR = Path(__file__).resolve().parent
DEFAULT_CONFIG_PATH = ORION_DIR / "orion_config.json"
SEVERITY_RANK = {"info": 0, "atencion": 1, "critico": 2}


def now_iso() -> str:
    return datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds")


def load_config(path: str | os.PathLike[str] | None = None) -> dict[str, Any]:
    config_path = Path(path) if path else DEFAULT_CONFIG_PATH
    with config_path.open("r", encoding="utf-8") as handle:
        config = json.load(handle)
    config["_config_path"] = str(config_path.resolve())
    config["_orion_dir"] = str(config_path.resolve().parent)
    return config


def project_root(config: dict[str, Any]) -> Path:
    return Path(config["project_root"]).resolve()


def issue(
    severity: str,
    evidence: str,
    probable_cause: str,
    affected: str,
    suggestion: str,
    *,
    commands: list[str] | None = None,
    user_intervention: bool = False,
    safely_repairable: bool = False,
    conflict_in_progress: bool = False,
) -> dict[str, Any]:
    if severity not in SEVERITY_RANK:
        severity = "atencion"
    return {
        "gravedad": severity,
        "evidencia": str(evidence),
        "causa_probable": str(probable_cause),
        "afectado": str(affected),
        "solucion_sugerida": str(suggestion),
        "comandos_recomendados": list(commands or []),
        "requiere_intervencion_usuario": bool(user_intervention),
        "reparable_de_forma_segura": bool(safely_repairable),
        "posible_conflicto_trabajo_en_curso": bool(conflict_in_progress),
    }


def result(module: str, problems: list[dict[str, Any]] | None = None, **metrics: Any) -> dict[str, Any]:
    problems = problems or []
    highest = max((SEVERITY_RANK.get(p.get("gravedad", "info"), 0) for p in problems), default=0)
    state = "critico" if highest >= 2 else "atencion" if highest == 1 else "ok"
    return {"module": module, "status": state, "problems": problems, "metrics": metrics}


def failure_result(module: str, exc: BaseException) -> dict[str, Any]:
    return result(
        module,
        [issue(
            "atencion",
            f"{type(exc).__name__}: {exc}",
            "El chequeo interno de Orion produjo una excepcion controlada.",
            module,
            "Revisar el reporte y ejecutar nuevamente el modulo de forma aislada.",
            user_intervention=True,
        )],
        internal_error=True,
    )


def http_json(
    url: str,
    *,
    timeout: float = 3.0,
    method: str = "GET",
    payload: dict[str, Any] | None = None,
) -> tuple[int, dict[str, Any]]:
    data = None
    headers = {"Accept": "application/json"}
    if payload is not None:
        data = json.dumps(payload).encode("utf-8")
        headers["Content-Type"] = "application/json"
    request = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(request, timeout=max(0.1, timeout)) as response:
            body = response.read(2_000_000)
            parsed = json.loads(body.decode("utf-8")) if body else {}
            return int(response.status), parsed
    except urllib.error.HTTPError as exc:
        body = exc.read(100_000)
        try:
            parsed = json.loads(body.decode("utf-8")) if body else {}
        except (UnicodeDecodeError, json.JSONDecodeError):
            parsed = {"error": str(exc)}
        return int(exc.code), parsed


def port_open(host: str, port: int, timeout: float = 0.5) -> bool:
    try:
        with socket.create_connection((host, int(port)), timeout=max(0.05, timeout)):
            return True
    except OSError:
        return False


def tail_lines(path: Path, max_lines: int = 250, max_bytes: int = 512_000) -> list[str]:
    """Read only a bounded tail; never load an unbounded log into memory."""
    with path.open("rb") as handle:
        handle.seek(0, os.SEEK_END)
        size = handle.tell()
        handle.seek(max(0, size - max_bytes), os.SEEK_SET)
        data = handle.read(max_bytes)
    return data.decode("utf-8", errors="replace").splitlines()[-max(1, max_lines):]


def run_with_timeout(
    name: str,
    function: Callable[[], dict[str, Any]],
    timeout: float,
) -> dict[str, Any]:
    output: queue.Queue[tuple[bool, Any]] = queue.Queue(maxsize=1)

    def target() -> None:
        try:
            output.put((True, function()))
        except BaseException as exc:  # containment boundary is intentional
            output.put((False, exc))

    thread = threading.Thread(target=target, name=f"orion-check-{name}", daemon=True)
    thread.start()
    try:
        ok, value = output.get(timeout=max(0.1, timeout))
    except queue.Empty:
        return result(
            name,
            [issue(
                "atencion",
                f"El chequeo excedio {timeout:.1f}s.",
                "I/O lento, servicio ocupado o archivo bloqueado.",
                name,
                "Tratar el resultado como no concluyente y revisar en el siguiente ciclo.",
            )],
            inconclusive=True,
        )
    return value if ok else failure_result(name, value)


def elapsed_ms(started: float) -> int:
    return round((time.perf_counter() - started) * 1000)
