"""Router health checks using /api/brain/status and /api/brain/test."""

from __future__ import annotations

import time
from typing import Any

try:
    from .orion_common import elapsed_ms, failure_result, http_json, issue, result
except ImportError:
    from orion_common import elapsed_ms, failure_result, http_json, issue, result

EXPECTED_MODES = {"auto", "local", "fast", "smart", "balanced", "technical", "research", "deep"}


def check_router(config: dict[str, Any], *, include_test: bool = True) -> dict[str, Any]:
    started = time.perf_counter()
    base = str(config["backend_url"]).rstrip("/")
    timeout = float(config.get("check_timeout_seconds", 3.0))
    problems = []
    try:
        status, payload = http_json(f"{base}/api/brain/status", timeout=timeout)
        if status != 200 or not payload.get("ok"):
            problems.append(issue(
                "critico", f"HTTP {status}; ok={payload.get('ok')}",
                "El backend o el router no responde.", "/api/brain/status",
                "Revisar el backend; no modificar el router desde Orion.", user_intervention=True,
                conflict_in_progress=True,
            ))
            return result("router_checker", problems, elapsed_ms=elapsed_ms(started))

        modes = set(payload.get("modes") or [])
        missing = sorted(EXPECTED_MODES - modes)
        if missing:
            problems.append(issue(
                "atencion", f"Modos esperados ausentes: {', '.join(missing)}",
                "Contrato HTTP del router distinto al confirmado.", "router",
                "Reportar a la sesion cerebro sin intervenir.", user_intervention=True,
                conflict_in_progress=True,
            ))

        runtime = payload.get("runtime") or {}
        stats = runtime.get("stats") or {}
        unhealthy = []
        for brain in ("fast", "smart"):
            item = stats.get(brain) or {}
            calls, errors = int(item.get("calls") or 0), int(item.get("errors") or 0)
            if calls >= 3 and errors / calls >= 0.5:
                unhealthy.append(f"{brain}: {errors}/{calls} errores, ultimo={item.get('last_error_type', '')}")
        if unhealthy:
            problems.append(issue(
                "atencion", "; ".join(unhealthy),
                "Timeouts o fallos acumulados en cerebros activos.", "router/modelos",
                "Posible conflicto con trabajo en curso: solo reportar, no intervenir.",
                user_intervention=True, conflict_in_progress=True,
            ))

        test_selection = None
        if include_test:
            test_status, test_payload = http_json(
                f"{base}/api/brain/test", timeout=timeout, method="POST",
                payload={"message": "hola", "mode": "auto", "execute": False},
            )
            if test_status != 200 or not test_payload.get("ok"):
                problems.append(issue(
                    "atencion", f"Prueba no ejecutiva: HTTP {test_status}",
                    "El endpoint de prueba no pudo clasificar una entrada minima.", "/api/brain/test",
                    "Revisar con la sesion cerebro; Orion no cambia el router.", conflict_in_progress=True,
                ))
            else:
                test_selection = test_payload.get("selection")

        return result(
            "router_checker", problems, elapsed_ms=elapsed_ms(started),
            modes=sorted(modes), current_mode=runtime.get("mode"), test_selection=test_selection,
        )
    except Exception as exc:
        return failure_result("router_checker", exc)
