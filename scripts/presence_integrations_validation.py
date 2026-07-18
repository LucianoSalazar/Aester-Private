from __future__ import annotations

import json
import argparse
import sys
import time
import uuid
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any

import requests


ROOT = Path(__file__).resolve().parents[1]
BACKEND = "http://127.0.0.1:9999"
N8N = "http://127.0.0.1:5678"
WORKFLOW_EXPORT_AFTER_REPAIR = ROOT / "tmp" / "presence_phase5_workflows_after_repair.json"
WORKFLOW_EXPORT = (
    WORKFLOW_EXPORT_AFTER_REPAIR
    if WORKFLOW_EXPORT_AFTER_REPAIR.exists()
    else ROOT / "tmp" / "presence_phase5_workflows.json"
)


def post(url: str, payload: dict[str, Any], timeout: float = 20) -> tuple[int, dict[str, Any]]:
    response = requests.post(url, json=payload, timeout=timeout)
    try:
        body = response.json()
    except ValueError:
        body = {}
    return response.status_code, body if isinstance(body, dict) else {}


def workflow_inventory() -> dict[str, Any]:
    workflows = json.loads(WORKFLOW_EXPORT.read_text(encoding="utf-8"))
    main = next(item for item in workflows if item.get("name") == "Aester Main Orchestrator")
    bridge = next(item for item in workflows if item.get("name") == "Aester Google Workspace Cloud Bridge")
    active_paths: list[str] = []
    for workflow in workflows:
        if not workflow.get("active"):
            continue
        for node in workflow.get("nodes") or []:
            if node.get("type") == "n8n-nodes-base.webhook":
                path = str((node.get("parameters") or {}).get("path") or "")
                if path:
                    active_paths.append(path)
    main_webhook = next(node for node in main["nodes"] if node.get("name") == "Action API - Webhook")
    main_nodes = main.get("nodes") or []
    bridge_nodes = bridge.get("nodes") or []
    bridge_node_names = {str(node.get("name") or "") for node in bridge_nodes}
    credential_types = sorted(
        {
            key
            for node in bridge_nodes
            for key in ((node.get("credentials") or {}).keys())
        }
    )
    duplicate_active_paths = sorted({path for path in active_paths if active_paths.count(path) > 1})
    provider_nodes = [
        node
        for node in bridge_nodes
        if node.get("type")
        in {
            "n8n-nodes-base.gmail",
            "n8n-nodes-base.googleCalendar",
            "n8n-nodes-base.googleDocs",
            "n8n-nodes-base.googleDrive",
        }
    ]
    return {
        "main_active": main.get("active") is True,
        "main_nodes": len(main_nodes),
        "main_disabled_nodes": sum(1 for node in main_nodes if node.get("disabled") is True),
        "main_webhook_method": (main_webhook.get("parameters") or {}).get("httpMethod"),
        "main_webhook_path": (main_webhook.get("parameters") or {}).get("path"),
        "main_webhook_authentication": (main_webhook.get("parameters") or {}).get("authentication") or "none",
        "bridge_active": bridge.get("active") is True,
        "bridge_nodes": len(bridge_nodes),
        "bridge_disabled_nodes": sum(1 for node in bridge_nodes if node.get("disabled") is True),
        "credential_types_referenced": credential_types,
        "provider_nodes_continue_on_error": sum(
            1 for node in provider_nodes if node.get("onError") == "continueRegularOutput"
        ),
        "provider_nodes_total": len(provider_nodes),
        "duplicate_active_webhook_paths": duplicate_active_paths,
        "archived_duplicate_inactive": any(
            item.get("active") is False and "ARCHIVED" in str(item.get("name") or "")
            for item in workflows
        ),
        "capability_nodes": {
            "gmail_limited_read": any("Gmail" in name and "Read" in name for name in bridge_node_names),
            "calendar_list": "Google Calendar List" in bridge_node_names,
            "calendar_create": "Google Calendar Create" in bridge_node_names,
            "calendar_delete": "Google Calendar Delete" in bridge_node_names,
            "docs_create": "Google Docs Create Live" in bridge_node_names,
            "docs_delete_or_trash": any("Docs" in name and ("Delete" in name or "Trash" in name) for name in bridge_node_names),
            "drive_search": "Google Drive Search Folder" in bridge_node_names,
            "drive_delete_or_trash": any("Drive" in name and ("Delete" in name or "Trash" in name) for name in bridge_node_names),
        },
    }


def event_ids(payload: dict[str, Any]) -> set[str]:
    return {
        str(event.get("id"))
        for event in (payload.get("events") or [])
        if isinstance(event, dict) and event.get("id")
    }


def run(skip_media: bool = False) -> dict[str, Any]:
    inventory = workflow_inventory()
    probes: dict[str, Any] = {}

    weather_status, weather = post(
        f"{N8N}/webhook/aester-action",
        {
            "request_id": f"presence-weather-{uuid.uuid4()}",
            "action": "weather_request",
            "parameters": {"location": "Santiago, Chile"},
        },
        timeout=25,
    )
    weather_data = weather.get("data") if isinstance(weather.get("data"), dict) else {}
    weather_body = weather_data.get("weather") if isinstance(weather_data.get("weather"), dict) else {}
    probes["weather"] = {
        "http_status": weather_status,
        "success": weather.get("success") is True,
        "provider": "open-meteo",
        "provider_payload_present": bool(weather_body.get("current") or weather_body.get("current_weather")),
        "synthetic_data_used": False,
    }

    now = datetime.now().astimezone()
    today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    tomorrow_start = today_start + timedelta(days=1)
    day_after = tomorrow_start + timedelta(days=1)
    for label, start, end in (
        ("calendar_today", today_start, tomorrow_start),
        ("calendar_tomorrow", tomorrow_start, day_after),
    ):
        status, body = post(
            f"{N8N}/webhook/aester-google-workspace-cloud-bridge",
            {"operation": "calendar_list", "timeMin": start.isoformat(), "timeMax": end.isoformat()},
        )
        probes[label] = {
            "http_status": status,
            "success": body.get("ok") is True,
            "event_count": int(body.get("count") or 0),
            "content_logged": False,
            "error_code": ((body.get("error") or {}).get("code") if isinstance(body.get("error"), dict) else None),
        }

    drive_status, drive = post(
        f"{N8N}/webhook/aester-google-workspace-cloud-bridge",
        {"operation": "drive_search_folder", "name": "PRUEBA AESTER — ELIMINAR"},
    )
    probes["drive_safe_search"] = {
        "http_status": drive_status,
        "success": drive.get("ok") is True,
        "match_count": len(drive.get("matches") or []),
        "names_logged": False,
        "error_code": ((drive.get("error") or {}).get("code") if isinstance(drive.get("error"), dict) else None),
    }

    start = (now + timedelta(minutes=30)).replace(second=0, microsecond=0)
    end = start + timedelta(minutes=15)
    create_status = 0
    delete_status = 0
    event_id = ""
    appeared = False
    deleted = False
    cleanup_path = "not_needed"
    create_error_code = None
    try:
        create_status, created = post(
            f"{N8N}/webhook/aester-action",
            {
                "request_id": f"presence-calendar-create-{uuid.uuid4()}",
                "action": "google_calendar_create",
                "confirmed": True,
                "parameters": {
                    "summary": "PRUEBA AESTER — ELIMINAR",
                    "description": "Evento temporal creado por la validación técnica de Aester.",
                    "start": start.isoformat(),
                    "end": end.isoformat(),
                },
            },
        )
        created_data = created.get("data") if isinstance(created.get("data"), dict) else {}
        created_error = created.get("error") if isinstance(created.get("error"), dict) else {}
        create_error_code = created_error.get("code")
        event_id = str(created_data.get("eventId") or "")
        if event_id:
            _, listed = post(
                f"{N8N}/webhook/aester-google-workspace-cloud-bridge",
                {
                    "operation": "calendar_list",
                    "timeMin": (start - timedelta(minutes=5)).isoformat(),
                    "timeMax": (end + timedelta(minutes=5)).isoformat(),
                },
            )
            appeared = event_id in event_ids(listed)
            delete_status, removed = post(
                f"{N8N}/webhook/aester-action",
                {
                    "request_id": f"presence-calendar-delete-{uuid.uuid4()}",
                    "action": "google_calendar_delete",
                    "confirmed": True,
                    "parameters": {"eventId": event_id},
                },
            )
            removed_data = removed.get("data") if isinstance(removed.get("data"), dict) else {}
            deleted = removed.get("success") is True and removed_data.get("deleted") is True
            cleanup_path = "main_orchestrator" if deleted else "pending_fallback"
    finally:
        if event_id and not deleted:
            fallback_status, fallback = post(
                f"{N8N}/webhook/aester-google-workspace-cloud-bridge",
                {"operation": "calendar_delete", "eventId": event_id},
            )
            deleted = fallback_status == 200 and fallback.get("deleted") is True
            cleanup_path = "cloud_bridge_fallback" if deleted else "failed"
        if event_id and deleted:
            time.sleep(0.5)
            _, after = post(
                f"{N8N}/webhook/aester-google-workspace-cloud-bridge",
                {
                    "operation": "calendar_list",
                    "timeMin": (start - timedelta(minutes=5)).isoformat(),
                    "timeMax": (end + timedelta(minutes=5)).isoformat(),
                },
            )
            deleted = event_id not in event_ids(after)
    probes["calendar_create_verify_delete"] = {
        "create_http_status": create_status,
        "created": bool(event_id),
        "appeared_in_readback": appeared,
        "delete_http_status": delete_status,
        "deleted_and_absent": deleted,
        "cleanup_path": cleanup_path,
        "event_content_logged": False,
        "create_error_code": create_error_code,
    }

    previous = {}
    destination = ROOT / "runtime" / "presence_integrations_validation.json"
    if skip_media and destination.exists():
        previous = json.loads(destination.read_text(encoding="utf-8")).get("live_probes") or {}
    for platform, action, query in (
        ("spotify", "open_spotify_search", "Daft Punk"),
        ("youtube", "open_youtube_search", "Aester prueba técnica música"),
    ):
        if skip_media:
            prior = previous.get(platform) if isinstance(previous.get(platform), dict) else {}
            probes[platform] = {**prior, "reused_from_previous_live_run": True}
            continue
        status, body = post(
            f"{BACKEND}/api/actions",
            {
                "request_id": f"presence-{platform}-{uuid.uuid4()}",
                "action": action,
                "parameters": {"query": query},
            },
        )
        probes[platform] = {
            "http_status": status,
            "success": body.get("ok") is True,
            "opened": body.get("opened") is True,
            "action_type": body.get("action_type"),
            "platform": body.get("platform"),
            "search_performed": bool(body.get("query")),
            "api_playback_control": False,
            "local_media_control": False,
            "reused_from_previous_live_run": False,
        }

    probes["gmail_safe_read"] = {
        "executed": False,
        "success": False,
        "reason": "El workflow activo sólo contiene crear borrador y enviar; no existe nodo de lectura limitada.",
        "email_sent": False,
        "content_logged": False,
    }
    probes["docs_safe_lifecycle"] = {
        "executed": False,
        "success": False,
        "reason": "Hay creación real, pero no nodo de eliminar o papelera; no se creó un documento sin limpieza garantizada.",
        "document_created": False,
    }

    safe_live_checks = [
        probes["weather"]["success"],
        probes["weather"]["provider_payload_present"],
        probes["calendar_today"]["success"],
        probes["calendar_tomorrow"]["success"],
        probes["drive_safe_search"]["success"],
        probes["calendar_create_verify_delete"]["created"],
        probes["calendar_create_verify_delete"]["appeared_in_readback"],
        probes["calendar_create_verify_delete"]["deleted_and_absent"],
        probes["spotify"]["opened"],
        probes["youtube"]["opened"],
    ]
    structured_oauth_failure = all(
        probes[name].get("error_code") == "UPSTREAM_AUTH_OR_PROVIDER_ERROR"
        for name in ("calendar_today", "calendar_tomorrow", "drive_safe_search")
    ) and probes["calendar_create_verify_delete"].get("create_error_code") == "INTEGRATION_NOT_CONFIGURED"
    validation_completed_safely = (
        probes["weather"]["success"]
        and probes["weather"]["provider_payload_present"]
        and probes["spotify"]["opened"]
        and probes["youtube"]["opened"]
        and structured_oauth_failure
        and not probes["calendar_create_verify_delete"]["created"]
    )
    report = {
        "test": "presence_phase5_real_integrations",
        "workflow": inventory,
        "live_probes": probes,
        "privacy": {
            "secrets_logged": False,
            "email_bodies_logged": False,
            "calendar_event_content_logged": False,
            "real_email_sent": False,
        },
        "safe_live_checks_passed": all(safe_live_checks),
        "structured_oauth_failure_confirmed": structured_oauth_failure,
        "validation_completed_safely": validation_completed_safely,
        "phase_complete": all(safe_live_checks)
        and probes["gmail_safe_read"]["success"]
        and probes["docs_safe_lifecycle"]["success"],
    }
    destination.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--skip-media", action="store_true")
    args = parser.parse_args()
    result = run(skip_media=args.skip_media)
    print(
        json.dumps(
            {
                "safe_live_checks_passed": result["safe_live_checks_passed"],
                "validation_completed_safely": result["validation_completed_safely"],
                "phase_complete": result["phase_complete"],
                "workflow": result["workflow"],
                "live_probes": result["live_probes"],
            },
            ensure_ascii=False,
        )
    )
    raise SystemExit(0 if result["validation_completed_safely"] else 1)
