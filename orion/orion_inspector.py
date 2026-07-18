"""Daily and on-demand deep inspection, including scoped voice/text commands."""

from __future__ import annotations

import re
import time
from pathlib import Path
from typing import Any, Callable

try:
    from .config_validator import validate_config
    from .extension_checker import check_extensions
    from .log_analyzer import analyze_logs
    from .memory_auditor import audit_memory
    from .model_checker import check_models
    from .n8n_monitor import check_n8n
    from .orion_common import elapsed_ms, run_with_timeout
    from .orion_reporter import build_report, write_report
    from .performance_monitor import check_performance
    from .router_checker import check_router
except ImportError:
    from config_validator import validate_config
    from extension_checker import check_extensions
    from log_analyzer import analyze_logs
    from memory_auditor import audit_memory
    from model_checker import check_models
    from n8n_monitor import check_n8n
    from orion_common import elapsed_ms, run_with_timeout
    from orion_reporter import build_report, write_report
    from performance_monitor import check_performance
    from router_checker import check_router


def _checks(config: dict[str, Any]) -> dict[str, Callable[[], dict[str, Any]]]:
    return {
        "config": lambda: validate_config(config),
        "extensions": lambda: check_extensions(config),
        "logs": lambda: analyze_logs(config, deep=True),
        "memory": lambda: audit_memory(config),
        "models": lambda: check_models(config),
        "n8n": lambda: check_n8n(config),
        "performance": lambda: check_performance(config),
        "router": lambda: check_router(config, include_test=True),
    }


def inspect(config: dict[str, Any], scope: str = "full", *, write: bool = True, review_type: str = "profunda") -> dict[str, Any]:
    started = time.perf_counter()
    available = _checks(config)
    aliases = {
        "full": list(available), "aester": list(available), "bugs": ["config", "logs", "performance", "router"],
        "memory": ["memory"], "models": ["models", "router"], "n8n": ["n8n"], "extensions": ["extensions"],
        "logs": ["logs"], "performance": ["performance"], "router": ["router"],
    }
    selected = aliases.get(scope, [scope] if scope in available else list(available))
    timeout = float(config.get("deep_check_timeout_seconds", 12.0))
    modules = [run_with_timeout(name, available[name], timeout) for name in selected]
    report = build_report(review_type, modules, scope=scope, elapsed_ms=elapsed_ms(started))
    if write:
        report["paths"] = write_report(report, Path(config["_orion_dir"]) / "reports")
    return report


def command_scope(command: str) -> str | None:
    text = re.sub(r"[^a-z0-9áéíóúñ ]+", " ", command.lower()).strip()
    if not text.startswith("orion"):
        return None
    if "memoria" in text:
        return "memory"
    if "modelo" in text:
        return "models"
    if "n8n" in text or "gateway" in text or "cloudflare" in text:
        return "n8n"
    if "extension" in text or "extensión" in text or "extensiones" in text:
        return "extensions"
    if "bug" in text:
        return "bugs"
    if "aester" in text or "completa" in text or "completo" in text:
        return "full"
    return None


def inspect_command(config: dict[str, Any], command: str, *, write: bool = True) -> dict[str, Any] | None:
    scope = command_scope(command)
    return inspect(config, scope, write=write, review_type="bajo_demanda") if scope else None
