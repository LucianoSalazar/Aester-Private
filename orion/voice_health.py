"""Read-only voice health check honoring Codex voice repair coordination."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

try:
    from .orion_common import http_json, issue, result
except ImportError:
    from orion_common import http_json, issue, result


def check_voice(config: dict[str, Any]) -> dict[str, Any]:
    root = Path(config["project_root"])
    coordination_path = root / "runtime" / "coordination" / "voice-repair.json"
    validation_path = root / "runtime" / "coordination" / "stt-validation.json"
    coordination = json.loads(coordination_path.read_text(encoding="utf-8")) if coordination_path.exists() else {}
    state = coordination.get("status", "unknown")
    if state in {"repairing", "testing"}:
        return result("voice_health", repair_state=state, mode="observe_only", locked_files=coordination.get("locked_files", []))

    problems = []
    status, engines = http_json(f'{config["backend_url"]}/api/tts/engines', timeout=2.0)
    current = engines.get("current") if status == 200 else None
    selected = next((item for item in engines.get("engines", []) if item.get("id") == current), {})
    if status != 200 or current == "silent" or selected.get("available") is not True:
        problems.append(issue("critico", "voice.tts.engine_unavailable", "Motor TTS ausente o en silencio.", "voice.tts", "Avisar; permitir como maximo un reinicio controlado."))

    validation = json.loads(validation_path.read_text(encoding="utf-8")) if validation_path.exists() else {}
    if int(validation.get("score", 0)) < 4:
        problems.append(issue("atencion", "voice.stt.low_confidence", "Menos de cuatro intenciones entendidas.", "voice.stt", "Solicitar nueva validacion humana."))
    if validation.get("cycle", {}).get("spoken") is not True:
        problems.append(issue("critico", "voice.tts.playback_failed", "El ultimo ciclo no termino reproduccion.", "voice.pipeline", "Registrar y reintentar una sola vez."))
    return result("voice_health", problems, repair_state=state, tts_engine=current, stt_score=validation.get("score"), cycle_spoken=validation.get("cycle", {}).get("spoken"))
