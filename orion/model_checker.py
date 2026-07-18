"""Model availability checks through Aester's public diagnostic API only."""

from __future__ import annotations

import time
from typing import Any

try:
    from .orion_common import elapsed_ms, failure_result, http_json, issue, result
except ImportError:
    from orion_common import elapsed_ms, failure_result, http_json, issue, result


def check_models(config: dict[str, Any]) -> dict[str, Any]:
    started = time.perf_counter()
    base = str(config["backend_url"]).rstrip("/")
    timeout = float(config.get("check_timeout_seconds", 3.0))
    problems = []
    try:
        status, payload = http_json(f"{base}/api/brain/models", timeout=timeout)
        if status != 200 or not payload.get("ok"):
            problems.append(issue(
                "critico", f"HTTP {status}; error={payload.get('error', '')}",
                "El backend o su diagnostico de modelos no esta disponible.",
                "/api/brain/models", "Verificar el backend y Ollama sin cambiar modelos.",
                commands=["curl http://127.0.0.1:9999/api/brain/models"], user_intervention=True,
                conflict_in_progress=True,
            ))
            return result("model_checker", problems, elapsed_ms=elapsed_ms(started))

        installed = set(payload.get("installed_models") or [])
        brains = payload.get("config", {}).get("brains") or []
        configured = {
            brain.get("model") for brain in brains
            if brain.get("enabled") and brain.get("provider") == "OLLAMA" and brain.get("model")
        }
        missing = sorted(configured - installed)
        if missing:
            problems.append(issue(
                "critico", f"Modelos configurados no instalados: {', '.join(missing)}",
                "La configuracion activa referencia modelos ausentes.",
                "modelos Ollama", "Coordinar con la sesion cerebro; Orion no instala ni cambia modelos.",
                user_intervention=True, conflict_in_progress=True,
            ))
        process = payload.get("ollama_process") or {}
        if process.get("online") is False:
            problems.append(issue(
                "critico", "El endpoint informa ollama_process.online=false.",
                "Ollama esta detenido o no responde.", "Ollama",
                "Verificar Ollama desde la sesion cerebro; mantener el fallback local.",
                user_intervention=True, conflict_in_progress=True,
            ))
        return result(
            "model_checker", problems, elapsed_ms=elapsed_ms(started),
            installed_count=len(installed), configured_models=sorted(configured),
            ollama_online=process.get("online"),
        )
    except Exception as exc:
        return failure_result("model_checker", exc)
