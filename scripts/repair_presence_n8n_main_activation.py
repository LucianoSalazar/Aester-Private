from __future__ import annotations

import json
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "tmp" / "presence_phase5_workflows_after_repair.json"
DESTINATION = ROOT / "tmp" / "presence_phase5_main_repaired.json"
WORKFLOW_NAME = "Aester Main Orchestrator"


def run() -> dict[str, object]:
    workflows = json.loads(SOURCE.read_text(encoding="utf-8"))
    workflow = next(item for item in workflows if item.get("name") == WORKFLOW_NAME)
    trigger = next(item for item in workflow.get("nodes") or [] if item.get("name") == "Telegram Trigger")
    trigger["disabled"] = True
    workflow["active"] = True
    workflow["meta"] = {
        **(workflow.get("meta") or {}),
        "presencePhase5ActivationRepair": True,
        "presencePhase5DisabledTrigger": "Telegram Trigger",
        "presencePhase5Reason": "invalid_trigger_registration_blocked_action_api",
    }
    workflow.pop("activeVersionId", None)
    workflow.pop("versionId", None)
    DESTINATION.write_text(json.dumps([workflow], ensure_ascii=False, indent=2), encoding="utf-8")
    return {
        "workflow": WORKFLOW_NAME,
        "disabled_node": "Telegram Trigger",
        "action_api_preserved": any(
            item.get("name") == "Action API - Webhook" for item in workflow.get("nodes") or []
        ),
        "telegram_send_preserved": any(
            item.get("name") == "Action API - Telegram Send" for item in workflow.get("nodes") or []
        ),
        "output": str(DESTINATION),
    }


if __name__ == "__main__":
    print(json.dumps(run(), ensure_ascii=False))
