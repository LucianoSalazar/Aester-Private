from __future__ import annotations

import json
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "tmp" / "presence_phase5_workflows.json"
DESTINATION = ROOT / "tmp" / "presence_phase5_google_bridge_repaired.json"
WORKFLOW_NAME = "Aester Google Workspace Cloud Bridge"
PROVIDER_TYPES = {
    "n8n-nodes-base.gmail",
    "n8n-nodes-base.googleCalendar",
    "n8n-nodes-base.googleDocs",
    "n8n-nodes-base.googleDrive",
}
NORMALIZERS = {
    "Normalize Folder Search",
    "Normalize Folder Create",
    "Normalize Upload Text",
    "Normalize Update Text",
    "Normalize Docs Create",
    "Normalize Calendar List",
    "Normalize Calendar Create",
    "Normalize Gmail Draft",
    "Normalize Gmail Send",
    "Normalize Calendar Delete",
}
ERROR_GUARD = (
    "\nconst upstreamFailure = $input.all().map(item => item.json || {}).find(item => item.error);"
    "\nif (upstreamFailure) return [{ json: { ok: false, operation: req.operation, "
    "error: { code: \"UPSTREAM_AUTH_OR_PROVIDER_ERROR\" } } }];"
)


def inject_error_guard(code: str) -> str:
    if "UPSTREAM_AUTH_OR_PROVIDER_ERROR" in code:
        return code
    separator = code.find(";")
    if separator < 0:
        raise ValueError("Normalizador sin declaración inicial reconocible")
    return f"{code[: separator + 1]}{ERROR_GUARD}{code[separator + 1:]}"


def run() -> dict[str, object]:
    workflows = json.loads(SOURCE.read_text(encoding="utf-8"))
    workflow = next(item for item in workflows if item.get("name") == WORKFLOW_NAME)
    providers = 0
    normalizers = 0
    for node in workflow.get("nodes") or []:
        if node.get("type") in PROVIDER_TYPES:
            node["onError"] = "continueRegularOutput"
            providers += 1
        if node.get("name") in NORMALIZERS:
            parameters = node.setdefault("parameters", {})
            parameters["jsCode"] = inject_error_guard(str(parameters.get("jsCode") or ""))
            normalizers += 1
    if providers < 10 or normalizers < 10:
        raise RuntimeError(f"Workflow inesperado: providers={providers}, normalizers={normalizers}")
    workflow["active"] = True
    workflow["meta"] = {
        **(workflow.get("meta") or {}),
        "presencePhase5ErrorHandling": True,
        "presencePhase5ErrorCode": "UPSTREAM_AUTH_OR_PROVIDER_ERROR",
    }
    workflow.pop("activeVersionId", None)
    workflow.pop("versionId", None)
    DESTINATION.write_text(json.dumps([workflow], ensure_ascii=False, indent=2), encoding="utf-8")
    return {
        "workflow": WORKFLOW_NAME,
        "provider_nodes_hardened": providers,
        "normalizers_hardened": normalizers,
        "output": str(DESTINATION),
    }


if __name__ == "__main__":
    print(json.dumps(run(), ensure_ascii=False))
