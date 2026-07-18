"""Passive extension discovery and local-port health checks."""

from __future__ import annotations

import time
from pathlib import Path
from typing import Any

try:
    from .orion_common import elapsed_ms, failure_result, issue, port_open, project_root, result
except ImportError:
    from orion_common import elapsed_ms, failure_result, issue, port_open, project_root, result


def check_extensions(config: dict[str, Any]) -> dict[str, Any]:
    started = time.perf_counter()
    root = project_root(config)
    problems = []
    detected: dict[str, Any] = {}
    try:
        known_files = {
            "n8n": [root / "integrations" / "n8n_all.json", root / "server" / "aester" / "n8n-client.js"],
            "spotify": [root / "server" / "aester" / "modules" / "spotify-service.js"],
            "calendar": [root / "server" / "aester" / "modules" / "calendar-service.js"],
            "gmail": [root / "server" / "aester" / "modules" / "mail-n8n-service.js"],
            "telegram": [root / "data" / "aester" / "logs" / "telegram-cloudflared.log"],
        }
        for name, paths in known_files.items():
            detected[name] = {"configured": any(path.exists() for path in paths), "evidence": [str(p) for p in paths if p.exists()]}
        for name, port in (config.get("extension_ports") or {}).items():
            online = port_open("127.0.0.1", int(port), timeout=0.25)
            detected.setdefault(name, {})["port"] = int(port)
            detected[name]["online"] = online
            if name == "backend" and not online:
                problems.append(issue(
                    "critico", f"Puerto local {port} cerrado.", "Backend Aester detenido.",
                    f"{name}:{port}", "Iniciar Aester y repetir el chequeo.", user_intervention=True,
                ))
            elif name == "n8n" and detected.get("n8n", {}).get("configured") and not online:
                problems.append(issue(
                    "atencion", f"n8n configurado pero puerto {port} cerrado.",
                    "n8n puede estar detenido o reiniciandose.", f"n8n:{port}",
                    "Posible conflicto con trabajo en curso: solo reportar, no intervenir.",
                    user_intervention=True, conflict_in_progress=True,
                ))
        return result("extension_checker", problems, elapsed_ms=elapsed_ms(started), detected=detected)
    except Exception as exc:
        return failure_result("extension_checker", exc)
