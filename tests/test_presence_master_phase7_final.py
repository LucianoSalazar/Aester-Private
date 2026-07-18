from __future__ import annotations

import json
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]


def test_final_two_hour_soak_passed_with_exact_samples() -> None:
    report = json.loads((ROOT / "runtime" / "presence_final_soak_2h.json").read_text(encoding="utf-8"))
    assert report["passed"] is True
    assert report["duration_observed_seconds"] >= 7200
    assert report["sample_count"] == report["sample_target"] == 180
    assert report["rss_mb"]["stabilized_slope_mb_per_hour"] < 10


def test_final_soak_preserved_privacy_and_services() -> None:
    report = json.loads((ROOT / "runtime" / "presence_final_soak_2h.json").read_text(encoding="utf-8"))
    assert report["hotword"]["windows_observed"] >= 28000
    assert report["counters"] == {
        "unsolicited_activations": 0,
        "free_form_transcriptions": 0,
        "backend_responses": 0,
        "voice_errors": 0,
        "actions_observed": 0,
    }
    assert all(value == 0 for value in report["service_failures"].values())
    assert report["new_persisted_audio_file_count"] == 0
    assert report["free_form_transcript_log_lines"] == 0


def test_real_watchdog_recovery_preserved_frontend_and_ownership() -> None:
    report = json.loads((ROOT / "runtime" / "presence_watchdog_validation.json").read_text(encoding="utf-8"))
    assert report["passed"] is True
    assert report["recovery"]["pid_changed"] is True
    assert report["recovery"]["identity"]["cwd_matches_project"] is True
    assert report["recovery"]["identity"]["command_is_backend"] is True
    assert report["recovery"]["identity"]["owns_backend_port"] is True
    assert report["frontend"]["survived_backend_restart"] is True
    assert report["legitimate_busy_turn"]["restart_deferred"] is True
    assert report["unrelated_processes_terminated"] == 0


def test_final_docs_remain_honest_about_google_and_playback() -> None:
    final_report = (ROOT / "PRESENCE_MASTER_FINAL_REPORT.md").read_text(encoding="utf-8")
    guide = (ROOT / "PRESENCE_QUICK_GUIDE.md").read_text(encoding="utf-8")
    matrix = (ROOT / "PRESENCE_CAPABILITY_MATRIX.md").read_text(encoding="utf-8")
    assert "No se declara éxito total de Google Workspace" in final_report
    assert "jamás se envió correo" in final_report
    assert "prometer reproducción automática" in guide
    assert "Frontend | FUNCIONAL" in matrix
