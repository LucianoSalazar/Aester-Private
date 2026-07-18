from __future__ import annotations

import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile


ROOT = Path(__file__).resolve().parents[1]
PYTHON = ROOT / ".venv-memory" / "Scripts" / "python.exe"
BRIDGE = ROOT / "server" / "aester" / "memory" / "chroma_bridge.py"


def run(command: str, env: dict[str, str], payload: dict | None = None) -> dict:
    completed = subprocess.run(
        [str(PYTHON), str(BRIDGE), "--command", command],
        input=json.dumps(payload or {}),
        text=True,
        capture_output=True,
        env=env,
        check=False,
        timeout=60,
    )
    line = completed.stdout.strip().splitlines()[-1]
    result = json.loads(line)
    assert completed.returncode == 0, completed.stderr or result
    assert result["ok"] is True, result
    return result


with tempfile.TemporaryDirectory(prefix="aester-chroma-") as temp:
    memory = Path(temp) / "memory"
    memory.mkdir(parents=True)
    rows = [
        {
            "id": "ep-meeting",
            "type": "episodic",
            "content": "Tuvimos una reunión importante sobre el proyecto Aester",
            "active": True,
            "created_at": "2026-07-01T10:00:00.000Z",
            "importance": 0.9,
            "confidence": 0.9,
        },
        {
            "id": "ep-family",
            "type": "episodic",
            "content": "Almuerzo tranquilo con la familia",
            "active": True,
            "created_at": "2026-07-02T10:00:00.000Z",
        },
        {
            "id": "ep-inactive",
            "type": "episodic",
            "content": "Reunión antigua que ya no debe recuperarse",
            "active": False,
            "created_at": "2025-01-01T10:00:00.000Z",
        },
        {"id": "semantic", "type": "project", "content": "No pertenece a Chroma episódico", "active": True},
    ]
    facts = memory / "facts.jsonl"
    facts.write_text("\n".join(json.dumps(row, ensure_ascii=False) for row in rows) + "\n", encoding="utf-8")
    env = {
        **os.environ,
        "AESTER_MEMORY_DIR": str(memory),
        "AESTER_CHROMA_DIR": str(memory / "chroma"),
        "AESTER_FACTS_FILE": str(facts),
        "ANONYMIZED_TELEMETRY": "False",
    }

    first = run("migrate", env)
    second = run("migrate", env)
    assert first["migrated"] == 3
    assert second["collection_count"] == 3
    query = run("query", env, {"query": "encuentro de trabajo de Aester", "limit": 3})
    assert query["items"], query
    assert query["items"][0]["id"] == "ep-meeting", query
    assert all(item["id"] != "ep-inactive" for item in query["items"])
    print(json.dumps({"ok": True, "migrated": first["migrated"], "top_match": query["items"][0]["id"]}))
