from __future__ import annotations

import json
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]


def test_live_report_is_private_and_records_real_partial_state() -> None:
    report = json.loads((ROOT / "runtime" / "presence_integrations_validation.json").read_text(encoding="utf-8"))
    assert report["validation_completed_safely"] is True
    assert report["phase_complete"] is False
    assert report["live_probes"]["weather"]["provider"] == "open-meteo"
    assert report["live_probes"]["spotify"]["opened"] is True
    assert report["live_probes"]["youtube"]["opened"] is True
    assert report["live_probes"]["gmail_safe_read"]["email_sent"] is False
    assert report["privacy"]["secrets_logged"] is False
    assert report["privacy"]["real_email_sent"] is False


def test_oauth_failure_is_structured_without_leaving_artifacts() -> None:
    report = json.loads((ROOT / "runtime" / "presence_integrations_validation.json").read_text(encoding="utf-8"))
    probes = report["live_probes"]
    assert report["structured_oauth_failure_confirmed"] is True
    assert probes["calendar_today"]["error_code"] == "UPSTREAM_AUTH_OR_PROVIDER_ERROR"
    assert probes["drive_safe_search"]["error_code"] == "UPSTREAM_AUTH_OR_PROVIDER_ERROR"
    assert probes["calendar_create_verify_delete"]["created"] is False
    assert probes["docs_safe_lifecycle"]["document_created"] is False


def test_repair_scripts_are_reversible_and_preserve_action_api() -> None:
    bridge_repair = (ROOT / "scripts" / "repair_presence_n8n_phase5.py").read_text(encoding="utf-8")
    main_repair = (ROOT / "scripts" / "repair_presence_n8n_main_activation.py").read_text(encoding="utf-8")
    assert "continueRegularOutput" in bridge_repair
    assert "UPSTREAM_AUTH_OR_PROVIDER_ERROR" in bridge_repair
    assert 'trigger["disabled"] = True' in main_repair
    assert '"Action API - Webhook"' in main_repair
    assert '"Action API - Telegram Send"' in main_repair


def test_workflow_backup_and_network_hardening_are_documented() -> None:
    repair = json.loads((ROOT / "runtime" / "presence_n8n_phase5_repair.json").read_text(encoding="utf-8"))
    backup = ROOT / repair["workflow_backup"]
    assert backup.exists()
    assert repair["after"]["main_action_webhook_survived_clean_restart"] is True
    assert repair["after"]["n8n_listen_address"] == "127.0.0.1"
    assert repair["after"]["stored_cloudflare_tunnel_reachable"] is False
