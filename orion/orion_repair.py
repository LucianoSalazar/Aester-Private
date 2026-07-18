"""Create immutable backup copies and patch proposals; never apply patches."""

from __future__ import annotations

import hashlib
import json
import shutil
import uuid
from pathlib import Path
from typing import Any

try:
    from .orion_common import now_iso, project_root
except ImportError:
    from orion_common import now_iso, project_root


def _safe_source(config: dict[str, Any], source: str | Path) -> Path:
    root = project_root(config)
    path = Path(source).resolve()
    try:
        path.relative_to(root)
    except ValueError as exc:
        raise ValueError("Orion solo puede respaldar archivos dentro del proyecto activo") from exc
    if not path.is_file():
        raise FileNotFoundError(path)
    return path


def create_backup(config: dict[str, Any], source: str | Path, reason: str) -> dict[str, Any]:
    path = _safe_source(config, source)
    snapshots = Path(config["_orion_dir"]) / "snapshots"
    snapshots.mkdir(parents=True, exist_ok=True)
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    stamp = f"{now_iso().replace(':', '').replace('-', '')}_{uuid.uuid4().hex[:12]}"
    destination = snapshots / f"{stamp}_{digest[:10]}_{path.name}"
    if destination.exists():
        raise FileExistsError(destination)
    shutil.copy2(path, destination)
    manifest = destination.with_suffix(destination.suffix + ".json")
    manifest.write_text(json.dumps({
        "created_at": now_iso(), "source": str(path), "backup": str(destination),
        "sha256": digest, "reason": reason, "applied": False,
    }, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return {"backup": str(destination), "manifest": str(manifest), "sha256": digest}


def suggest_patch(config: dict[str, Any], source: str | Path, diff_text: str, reason: str) -> dict[str, Any]:
    backup = create_backup(config, source, reason)
    proposal = Path(backup["backup"] + ".proposal.diff")
    proposal.write_text(
        f"# PROPUESTA NO APLICADA\n# Motivo: {reason}\n# Fuente: {Path(source).resolve()}\n\n{diff_text.rstrip()}\n",
        encoding="utf-8",
    )
    return {**backup, "proposal": str(proposal), "applied": False}
