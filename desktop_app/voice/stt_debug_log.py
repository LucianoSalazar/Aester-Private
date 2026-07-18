from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
LOG_FILE = ROOT / "data" / "aester" / "logs" / "voice_stt_debug.log"


def _clean(value: Any, max_len: int = 180) -> Any:
    if isinstance(value, str):
        return value.replace("\r", " ").replace("\n", " ").strip()[:max_len]
    if isinstance(value, (int, float, bool)) or value is None:
        return value
    if isinstance(value, dict):
        return {str(k)[:60]: _clean(v, max_len) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [_clean(item, max_len) for item in value[:20]]
    return str(value)[:max_len]


def log_voice_debug(event: str, **data: Any) -> None:
    try:
        LOG_FILE.parent.mkdir(parents=True, exist_ok=True)
        payload = {
            "ts": datetime.now(timezone.utc).isoformat(),
            "event": str(event)[:80],
            **{key: _clean(value) for key, value in data.items()},
        }
        with LOG_FILE.open("a", encoding="utf-8") as handle:
            handle.write(json.dumps(payload, ensure_ascii=False) + "\n")
    except Exception:
        pass
