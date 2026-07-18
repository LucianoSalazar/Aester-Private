from __future__ import annotations

import hashlib
import json
import sys
import time
import uuid
from pathlib import Path

import requests


ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from presence.instrumented_engine import InstrumentedVoiceEngine


BACKEND = "http://127.0.0.1:9999"
MEMORY = ROOT / "data" / "aester" / "memory" / "conversation_recent.json"


def turn_ids() -> set[str]:
    try:
        payload = json.loads(MEMORY.read_text(encoding="utf-8"))
        return {
            str(turn.get("id"))
            for turn in (payload.get("turns") or [])
            if isinstance(turn, dict) and turn.get("id") is not None
        }
    except Exception:
        return set()


def route_action(payload: dict) -> tuple[str, str]:
    route = payload.get("route") if isinstance(payload.get("route"), dict) else {}
    data = route.get("data") if isinstance(route.get("data"), dict) else {}
    return str(route.get("kind") or ""), str(payload.get("action") or data.get("action") or "")


def safe_cleanup(directory: Path) -> bool:
    resolved = directory.resolve()
    expected_parent = (Path.home() / "Documents" / "Aester").resolve()
    if resolved.parent != expected_parent or not resolved.name.startswith("PRUEBA_AESTER_IDEMPOTENCIA_"):
        return False
    if resolved.exists():
        resolved.rmdir()
    return not resolved.exists()


def run() -> dict:
    memory_before = turn_ids()
    message = "Quiero escuchar jazz"
    web_response = requests.post(
        f"{BACKEND}/api/chat",
        json={"message": message, "source": "web-ui-validation"},
        timeout=35,
    )
    web_payload = web_response.json()

    engine = InstrumentedVoiceEngine(ROOT, BACKEND)
    turn_id = f"presence-core-{uuid.uuid4()}"
    engine.set_turn_context(turn_id, "click")
    presence_text, _presence_spoken = engine._send_to_chat(message)
    presence_meta = engine.last_backend_metadata
    memory_after = turn_ids()
    new_central_turn_ids = memory_after - memory_before

    web_route, web_action = route_action(web_payload)
    presence_route = str(presence_meta.get("route_kind") or "")
    presence_action = str(presence_meta.get("action") or "")
    web_text = str(web_payload.get("text") or web_payload.get("response") or "")
    parity = {
        "same_endpoint": True,
        "same_route": web_route == presence_route,
        "same_action": web_action == presence_action,
        "same_functional_response": hashlib.sha256(web_text.encode()).digest()
        == hashlib.sha256(presence_text.encode()).digest(),
        "web_http_status": web_response.status_code,
        "web_route": web_route,
        "presence_route": presence_route,
        "web_action": web_action,
        "presence_action": presence_action,
        "new_central_memory_turns": len(new_central_turn_ids),
        "presence_turn_id_sent": presence_meta.get("turn_id") == turn_id,
    }

    request_id = f"presence-idempotency-{uuid.uuid4()}"
    folder_name = f"PRUEBA_AESTER_IDEMPOTENCIA_{int(time.time())}"
    conflict_name = f"PRUEBA_AESTER_IDEMPOTENCIA_CONFLICT_{int(time.time())}"
    payload = {
        "request_id": request_id,
        "action": "create_folder",
        "parameters": {"base": "documents", "folder_name": folder_name},
    }
    created_path = None
    conflict_path = Path.home() / "Documents" / "Aester" / conflict_name
    try:
        first_response = requests.post(f"{BACKEND}/api/actions", json=payload, timeout=20)
        first = first_response.json()
        created_path = Path(str(first.get("path") or first.get("result", {}).get("path") or ""))
        second_response = requests.post(f"{BACKEND}/api/actions", json=payload, timeout=20)
        second = second_response.json()
        conflict_response = requests.post(
            f"{BACKEND}/api/actions",
            json={
                **payload,
                "parameters": {"base": "documents", "folder_name": conflict_name},
            },
            timeout=20,
        )
        conflict = conflict_response.json()
        idempotency = {
            "request_id_present": bool(request_id),
            "first_http_status": first_response.status_code,
            "second_http_status": second_response.status_code,
            "first_ok": first.get("ok") is True,
            "second_is_replay": second.get("idempotent_replay") is True,
            "same_path": str(first.get("path") or "") == str(second.get("path") or ""),
            "conflict_http_status": conflict_response.status_code,
            "conflict_state": conflict.get("state"),
            "conflict_not_created": not conflict_path.exists(),
        }
    finally:
        cleaned = safe_cleanup(created_path) if created_path and str(created_path) else False
        if conflict_path.exists():
            safe_cleanup(conflict_path)

    source_checks = {
        "ui_posts_api_chat": "/api/chat" in (ROOT / "src" / "components" / "chat.js").read_text(encoding="utf-8"),
        "presence_posts_api_chat": "/api/chat" in (ROOT / "presence" / "instrumented_engine.py").read_text(encoding="utf-8"),
        "api_invokes_handle_aester_chat": "handleAesterChat" in (ROOT / "server" / "routes" / "chat.js").read_text(encoding="utf-8"),
        "presence_has_no_tool_registry": not (ROOT / "presence" / "tool_registry.py").exists(),
        "presence_has_no_memory_file": not (ROOT / "data" / "presence" / "memory.json").exists(),
    }
    checks = [
        web_response.ok,
        parity["same_route"],
        parity["same_action"],
        parity["same_functional_response"],
        parity["new_central_memory_turns"] >= 2,
        parity["presence_turn_id_sent"],
        idempotency["first_ok"],
        idempotency["second_is_replay"],
        idempotency["same_path"],
        idempotency["conflict_http_status"] == 409,
        idempotency["conflict_not_created"],
        cleaned,
        all(source_checks.values()),
    ]
    report = {
        "test": "presence_core_parity_and_idempotency",
        "parity": parity,
        "idempotency": idempotency,
        "temporary_folder_cleaned": cleaned,
        "source_checks": source_checks,
        "privacy": {"message_content_logged": False, "response_content_logged": False},
        "known_limit": "POST /api/chat no consume request_id; la idempotencia efectiva está demostrada en /api/actions.",
        "passed": all(checks),
    }
    destination = ROOT / "runtime" / "presence_core_validation.json"
    destination.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    return report


if __name__ == "__main__":
    result = run()
    print(json.dumps(result, ensure_ascii=False))
    raise SystemExit(0 if result["passed"] else 1)
