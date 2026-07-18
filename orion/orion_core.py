"""Orion scheduler, fault containment boundary, and standalone CLI."""

from __future__ import annotations

import argparse
import json
import threading
import time
from datetime import datetime
from pathlib import Path
from typing import Any

try:
    from .orion_common import load_config, now_iso
    from .orion_inspector import inspect, inspect_command
    from .orion_reporter import build_report, write_report
    from .orion_watcher import run_light_checks
except ImportError:
    from orion_common import load_config, now_iso
    from orion_inspector import inspect, inspect_command
    from orion_reporter import build_report, write_report
    from orion_watcher import run_light_checks


def _state_path(config: dict[str, Any]) -> Path:
    return Path(config["_orion_dir"]) / "reports" / "runtime_state.json"


def _load_state(config: dict[str, Any]) -> dict[str, Any]:
    path = _state_path(config)
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return {"consecutive_failures": 0, "auto_disabled": False, "last_daily_date": ""}


def _save_state(config: dict[str, Any], state: dict[str, Any]) -> None:
    path = _state_path(config)
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_suffix(".tmp")
    temp.write_text(json.dumps(state, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    temp.replace(path)


def _record_crash(config: dict[str, Any], exc: BaseException, state: dict[str, Any]) -> None:
    state["consecutive_failures"] = int(state.get("consecutive_failures", 0)) + 1
    state["last_failure"] = {"at": now_iso(), "error": f"{type(exc).__name__}: {exc}"}
    if state["consecutive_failures"] >= int(config.get("failure_limit", 3)):
        state["auto_disabled"] = True
        state["auto_disabled_at"] = now_iso()
    _save_state(config, state)
    report = build_report("fallo_interno", [], error=state["last_failure"], auto_disabled=state.get("auto_disabled", False))
    report["estado_general"] = "CRITICO"
    report["problemas"] = [{
        "gravedad": "critico", "evidencia": state["last_failure"]["error"],
        "causa_probable": "Excepcion no controlada dentro del ciclo Orion.", "afectado": "Orion",
        "solucion_sugerida": "Revisar Orion; Aester continua independiente.", "comandos_recomendados": [],
        "requiere_intervencion_usuario": True, "reparable_de_forma_segura": False,
        "posible_conflicto_trabajo_en_curso": False,
    }]
    write_report(report, Path(config["_orion_dir"]) / "reports")


def run_scheduler(config: dict[str, Any], stop_event: threading.Event | None = None) -> None:
    stop_event = stop_event or threading.Event()
    state = _load_state(config)
    interval = max(60, int(config.get("watch_interval_seconds", 600)))
    while not stop_event.is_set() and config.get("enabled", False) and not state.get("auto_disabled", False):
        try:
            run_light_checks(config, write=True)
            today = datetime.now().date().isoformat()
            if datetime.now().hour >= int(config.get("daily_inspection_hour", 3)) and state.get("last_daily_date") != today:
                inspect(config, "full", write=True, review_type="profunda_diaria")
                state["last_daily_date"] = today
            state["consecutive_failures"] = 0
            state["last_success"] = now_iso()
            _save_state(config, state)
        except BaseException as exc:  # Orion must never propagate into Aester
            _record_crash(config, exc, state)
        stop_event.wait(interval)


def start_orion_background(config_path: str | None = None) -> threading.Thread | None:
    """Safe integration hook: returns immediately and never raises into Aester."""
    try:
        config = load_config(config_path)
        state = _load_state(config)
        if not config.get("enabled", False) or state.get("auto_disabled", False):
            return None
        thread = threading.Thread(target=run_scheduler, args=(config,), name="orion-core", daemon=True)
        thread.start()
        return thread
    except BaseException:
        return None


def _print_report(report: dict[str, Any] | None) -> int:
    if report is None:
        print(json.dumps({"ok": False, "error": "comando Orion no reconocido"}, ensure_ascii=False))
        return 2
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 1 if report.get("estado_general") == "CRITICO" else 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Orion Core - auditor deterministico de Aester")
    parser.add_argument("--config", default=None)
    sub = parser.add_subparsers(dest="action", required=True)
    sub.add_parser("watch")
    sub.add_parser("once")
    inspect_parser = sub.add_parser("inspect")
    inspect_parser.add_argument("--scope", default="full", choices=["full", "bugs", "memory", "models", "n8n", "extensions", "logs", "performance", "router"])
    command_parser = sub.add_parser("command")
    command_parser.add_argument("text")
    sub.add_parser("simulate-crash")
    args = parser.parse_args(argv)
    config = load_config(args.config)
    if args.action != "simulate-crash" and not config.get("enabled", False):
        print(json.dumps({"ok": True, "enabled": False, "message": "Orion desactivado; no se ejecuto ningun chequeo."}, ensure_ascii=False))
        return 0
    if args.action == "watch":
        run_scheduler(config)
        return 0
    if args.action == "once":
        return _print_report(run_light_checks(config))
    if args.action == "inspect":
        return _print_report(inspect(config, args.scope, review_type="bajo_demanda"))
    if args.action == "command":
        return _print_report(inspect_command(config, args.text))
    if args.action == "simulate-crash":
        state = _load_state(config)
        try:
            raise RuntimeError("fallo interno simulado")
        except RuntimeError as exc:
            _record_crash(config, exc, state)
        print(json.dumps({"ok": True, "contained": True, "state": _load_state(config)}, ensure_ascii=False, indent=2))
        return 0
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
