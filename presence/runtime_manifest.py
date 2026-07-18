from __future__ import annotations

import hashlib
import importlib.util
import json
import os
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


SAFE_ENV_PREFIXES = (
    "AESTER_PRESENCE_",
    "AESTER_HOTWORD_",
    "AESTER_STT_",
    "AESTER_WHISPER_",
    "AESTER_VOICE_",
    "AESTER_TTS_",
)


def _sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def _git_commit(root: Path) -> str:
    try:
        result = subprocess.run(
            ["git", "rev-parse", "HEAD"],
            cwd=str(root),
            capture_output=True,
            text=True,
            timeout=5,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        return result.stdout.strip() if result.returncode == 0 else ""
    except Exception:
        return ""


def _loaded_local_modules(root: Path) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    resolved_root = root.resolve()
    for name, module in sorted(sys.modules.items()):
        raw_path = getattr(module, "__file__", None)
        if not raw_path:
            continue
        path = Path(raw_path)
        try:
            resolved = path.resolve()
            if not resolved.is_file():
                continue
            relative = resolved.relative_to(resolved_root)
        except (OSError, ValueError):
            continue
        source = resolved
        if source.suffix == ".pyc":
            try:
                source = Path(importlib.util.source_from_cache(str(source))).resolve()
            except (ValueError, OSError):
                pass
        rows.append(
            {
                "module": name,
                "path": relative.as_posix(),
                "source_sha256": _sha256(source) if source.is_file() else "",
                "backup_like_path": any(
                    marker in relative.as_posix().lower()
                    for marker in (".bak", ".backup", "/backups/")
                ),
            }
        )
    return rows


def write_runtime_manifest(
    root: Path,
    *,
    backend_url: str,
    frontend_url: str,
    voice_status: dict[str, Any],
    hotword_status: dict[str, Any],
) -> Path:
    """Persist only non-secret runtime identity/configuration for auditability."""
    root = Path(root).resolve()
    modules = _loaded_local_modules(root)
    environment = {
        key: value
        for key, value in sorted(os.environ.items())
        if key.startswith(SAFE_ENV_PREFIXES)
        and not any(secret in key for secret in ("KEY", "TOKEN", "SECRET", "PASSWORD"))
    }
    manifest = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "pid": os.getpid(),
        "executable": sys.executable,
        "argv": list(sys.argv),
        "working_directory": os.getcwd(),
        "root": str(root),
        "git_commit": _git_commit(root),
        "entrypoint_sha256": _sha256(root / "aester_presence.py"),
        "loaded_local_modules": modules,
        "loaded_backup_module_count": sum(bool(row["backup_like_path"]) for row in modules),
        "environment_overrides": environment,
        "backend_url": backend_url,
        "frontend_url": frontend_url,
        "voice": voice_status,
        "hotword": hotword_status,
    }
    target = root / "runtime" / "presence_runtime_manifest.json"
    target.parent.mkdir(parents=True, exist_ok=True)
    temporary = target.with_suffix(".json.tmp")
    temporary.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    temporary.replace(target)
    return target
