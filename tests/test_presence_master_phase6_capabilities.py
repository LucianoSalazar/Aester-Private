from __future__ import annotations

import json
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]


def test_reversible_local_capabilities_leave_no_artifacts() -> None:
    report = json.loads((ROOT / "runtime" / "presence_capability_validation.json").read_text(encoding="utf-8"))
    assert report["passed"] is True
    assert report["note_lifecycle"]["absent_after_delete"] is True
    assert report["local_calendar_lifecycle"]["absent_after_delete"] is True
    assert report["move_dry_run"]["file_moved"] is False
    assert report["folder_preview"]["file_names_logged"] is False


def test_real_service_and_voice_status_is_recorded() -> None:
    report = json.loads((ROOT / "runtime" / "presence_capability_validation.json").read_text(encoding="utf-8"))
    assert report["service_status"]["backend"]["reachable"] is True
    assert report["service_status"]["n8n"]["reachable"] is True
    assert report["service_status"]["ollama"]["reachable"] is True
    assert report["voice_status"]["stt_configured"] is True
    assert report["tts_status"]["engine_count"] >= 1


def test_matrix_distinguishes_open_search_from_playback_control() -> None:
    matrix = (ROOT / "PRESENCE_CAPABILITY_MATRIX.md").read_text(encoding="utf-8")
    assert "Abrir/buscar en Spotify | FUNCIONAL" in matrix
    assert "Reproducir en Spotify | PARCIAL" in matrix
    assert "Pausar/reanudar Spotify | NO IMPLEMENTADA" in matrix
    assert "Gmail: envío | DESCARTADA POR SEGURIDAD" in matrix
    assert "Frontend | FUNCIONAL" in matrix


def test_capability_probe_does_not_add_unrestricted_windows_actions() -> None:
    report = json.loads((ROOT / "runtime" / "presence_capability_validation.json").read_text(encoding="utf-8"))
    assert report["windows_read_only_probe"]["exposed_as_central_actions"] is False
    assert "send_to_trash" not in report["central_tools"]
    assert "run_shell_command" not in report["central_tools"]
