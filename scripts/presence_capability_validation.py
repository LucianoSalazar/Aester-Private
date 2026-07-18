from __future__ import annotations

import json
import os
import uuid
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any

import psutil
import requests


ROOT = Path(__file__).resolve().parents[1]
BACKEND = "http://127.0.0.1:9999"


def request(method: str, path: str, **kwargs: Any) -> tuple[int, dict[str, Any]]:
    response = requests.request(method, f"{BACKEND}{path}", timeout=15, **kwargs)
    try:
        body = response.json()
    except ValueError:
        body = {}
    return response.status_code, body if isinstance(body, dict) else {}


def live_status(url: str, timeout: float = 4) -> dict[str, Any]:
    try:
        response = requests.get(url, timeout=timeout)
        return {"reachable": True, "http_status": response.status_code}
    except requests.RequestException:
        return {"reachable": False, "http_status": 0}


def note_lifecycle() -> dict[str, Any]:
    marker = f"PRUEBA_AESTER_NOTA_{uuid.uuid4().hex[:10]}"
    note_id = ""
    created = found = deleted = absent = False
    try:
        status, payload = request(
            "POST",
            "/api/modules/notes",
            json={"title": marker, "content": "Contenido temporal de validación técnica.", "tags": ["temporal"]},
        )
        note = payload.get("note") if isinstance(payload.get("note"), dict) else {}
        note_id = str(note.get("id") or "")
        created = status == 200 and payload.get("ok") is True and bool(note_id)
        _, search = request("GET", "/api/modules/notes", params={"q": marker})
        found = any(str(item.get("id")) == note_id for item in (search.get("notes") or []) if isinstance(item, dict))
    finally:
        if note_id:
            _, removed = request("DELETE", f"/api/modules/notes/{note_id}")
            deleted = removed.get("state") == "deleted"
            _, search = request("GET", "/api/modules/notes", params={"q": marker})
            absent = all(str(item.get("id")) != note_id for item in (search.get("notes") or []) if isinstance(item, dict))
    return {
        "created": created,
        "found_by_search": found,
        "deleted": deleted,
        "absent_after_delete": absent,
        "content_logged": False,
    }


def local_calendar_lifecycle() -> dict[str, Any]:
    marker = f"PRUEBA_AESTER_EVENTO_{uuid.uuid4().hex[:10]}"
    event_id = ""
    created = found = deleted = absent = False
    tomorrow = datetime.now().astimezone() + timedelta(days=1)
    try:
        status, payload = request(
            "POST",
            "/api/modules/calendar",
            json={
                "title": marker,
                "description": "Evento local temporal de validación técnica.",
                "date": tomorrow.strftime("%Y-%m-%d"),
                "time": "08:00",
                "reminderMinutes": 5,
            },
        )
        event = payload.get("event") if isinstance(payload.get("event"), dict) else {}
        event_id = str(event.get("id") or "")
        created = status == 200 and payload.get("ok") is True and bool(event_id)
        _, listed = request("GET", "/api/modules/calendar")
        found = any(str(item.get("id")) == event_id for item in (listed.get("events") or []) if isinstance(item, dict))
    finally:
        if event_id:
            _, removed = request("DELETE", f"/api/modules/calendar/{event_id}")
            deleted = removed.get("state") == "deleted"
            _, listed = request("GET", "/api/modules/calendar")
            absent = all(str(item.get("id")) != event_id for item in (listed.get("events") or []) if isinstance(item, dict))
    return {
        "created": created,
        "found": found,
        "deleted": deleted,
        "absent_after_delete": absent,
        "event_content_logged": False,
    }


def run() -> dict[str, Any]:
    status_code, status = request("GET", "/api/status")
    action_code, actions = request("GET", "/api/actions/status", params={"limit": 0})
    voice_code, voice = request("GET", "/api/voice/status")
    tts_code, tts = request("GET", "/api/tts/engines")
    brain_code, brain = request("GET", "/api/brain/status")
    modules_code, modules = request("GET", "/api/modules/status")
    module_data = modules.get("modules") if isinstance(modules.get("modules"), dict) else {}
    tools = {
        str(tool.get("action"))
        for tool in (actions.get("tools") or [])
        if isinstance(tool, dict) and tool.get("enabled") is not False
    }

    preview_code, preview = request(
        "POST",
        "/api/actions",
        json={
            "request_id": f"presence-preview-{uuid.uuid4()}",
            "action": "list_folder_preview",
            "parameters": {"base": "documents", "path": "", "limit": 5},
        },
    )
    preview_result = preview.get("result") if isinstance(preview.get("result"), dict) else {}

    dry_move_code, dry_move = request(
        "POST",
        "/api/actions",
        json={
            "request_id": f"presence-move-dry-{uuid.uuid4()}",
            "action": "move_file_dry_run",
            "parameters": {
                "base": "documents",
                "source": "Aester/PRUEBA_AESTER_ORIGEN_INEXISTENTE.txt",
                "destination": "Aester/PRUEBA_AESTER_DESTINO_INEXISTENTE.txt",
                "dry_run": True,
            },
        },
    )

    browser_code, browser = request(
        "POST",
        "/api/modules/browser/open",
        json={"url": f"{BACKEND}/api/status"},
    )

    disk = psutil.disk_usage(os.environ.get("SystemDrive", "C:") + os.sep)
    battery = psutil.sensors_battery()
    network_up = sum(1 for item in psutil.net_if_stats().values() if item.isup)
    service_status = {
        "backend": {"reachable": status_code == 200, "http_status": status_code},
        "frontend": live_status("http://127.0.0.1:8001"),
        "n8n": live_status("http://127.0.0.1:5678/healthz"),
        "ollama": live_status("http://127.0.0.1:11434/api/tags"),
    }

    report = {
        "test": "presence_phase6_capability_validation",
        "service_status": service_status,
        "status_endpoints": {
            "backend": status_code,
            "actions": action_code,
            "voice": voice_code,
            "tts": tts_code,
            "brain": brain_code,
            "modules": modules_code,
        },
        "central_tools": sorted(tools),
        "module_states": {
            "spotify": (module_data.get("spotify") or {}).get("state"),
            "weather": (module_data.get("weather") or {}).get("state"),
            "mail": (module_data.get("mail") or {}).get("state"),
            "documents": (module_data.get("documents") or {}).get("state"),
            "notes": (module_data.get("notes") or {}).get("state"),
            "calendar": (module_data.get("calendar") or {}).get("state"),
        },
        "note_lifecycle": note_lifecycle(),
        "local_calendar_lifecycle": local_calendar_lifecycle(),
        "folder_preview": {
            "http_status": preview_code,
            "success": preview.get("ok") is True,
            "returned_item_count": len(preview_result.get("items") or []),
            "file_names_logged": False,
        },
        "move_dry_run": {
            "http_status": dry_move_code,
            "success": dry_move.get("ok") is True,
            "state": dry_move.get("state"),
            "file_moved": False,
        },
        "browser_open": {
            "http_status": browser_code,
            "success": browser.get("ok") is True,
            "browser": browser.get("browser"),
            "opened_local_status_only": browser.get("url") == f"{BACKEND}/api/status",
        },
        "windows_read_only_probe": {
            "battery_available": battery is not None,
            "storage_total_gb": round(disk.total / 1024**3, 2),
            "storage_free_gb": round(disk.free / 1024**3, 2),
            "network_interfaces_up": network_up,
            "process_count": len(psutil.pids()),
            "exposed_as_central_actions": False,
        },
        "voice_status": {
            "ok": voice_code == 200,
            "stt_configured": bool(
                ((voice.get("status") or {}).get("native") or {}).get("configuredInDesktopApp")
                and ((voice.get("status") or {}).get("native") or {}).get("fasterWhisperInstalled")
            ),
        },
        "tts_status": {
            "ok": tts_code == 200,
            "engine_count": len(tts.get("engines") or tts.get("available") or []),
        },
        "brain_status": {
            "ok": brain_code == 200,
            "provider_reachable": bool(brain.get("ok") or brain.get("available") or brain.get("provider")),
        },
        "privacy": {
            "note_content_logged": False,
            "event_content_logged": False,
            "file_names_logged": False,
            "secrets_logged": False,
        },
    }
    required = [
        report["note_lifecycle"]["absent_after_delete"],
        report["local_calendar_lifecycle"]["absent_after_delete"],
        report["folder_preview"]["success"],
        report["move_dry_run"]["success"],
        report["browser_open"]["success"],
        service_status["backend"]["reachable"],
        service_status["n8n"]["reachable"],
        service_status["ollama"]["reachable"],
    ]
    report["passed"] = all(required)
    destination = ROOT / "runtime" / "presence_capability_validation.json"
    destination.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    return report


if __name__ == "__main__":
    result = run()
    print(
        json.dumps(
            {
                "passed": result["passed"],
                "service_status": result["service_status"],
                "note_lifecycle": result["note_lifecycle"],
                "local_calendar_lifecycle": result["local_calendar_lifecycle"],
                "folder_preview": result["folder_preview"],
                "move_dry_run": result["move_dry_run"],
                "browser_open": result["browser_open"],
            },
            ensure_ascii=False,
        )
    )
    raise SystemExit(0 if result["passed"] else 1)
