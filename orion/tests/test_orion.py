from __future__ import annotations

import json
import shutil
import socket
import sqlite3
import sys
import threading
import unittest
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from unittest.mock import patch

ORION_DIR = Path(__file__).resolve().parents[1]
if str(ORION_DIR) not in sys.path:
    sys.path.insert(0, str(ORION_DIR))

from config_validator import validate_config
from extension_checker import check_extensions
from log_analyzer import analyze_logs
from memory_auditor import audit_memory
from model_checker import check_models
from n8n_monitor import (
    _probe_execution_failure_rate,
    _probe_google_credentials,
    apply_alert_policy,
    evaluate_webhook_stats,
)
from orion_core import _load_state, _record_crash, start_orion_background
from orion_inspector import command_scope
from orion_repair import create_backup, suggest_patch
from orion_reporter import build_report, write_report
from orion_watcher import run_light_checks
from performance_monitor import check_performance
from router_checker import EXPECTED_MODES, check_router

TEST_TMP = ORION_DIR / "tests" / "tmp"


class FakeHandler(BaseHTTPRequestHandler):
    routes = {}

    def log_message(self, *_args):
        return

    def _respond(self):
        length = int(self.headers.get("Content-Length", "0") or 0)
        if length:
            self.rfile.read(length)
        entry = self.routes.get((self.command, self.path), (404, {"ok": False}))
        status, payload = entry
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    do_GET = _respond
    do_POST = _respond


class FakeServer:
    def __init__(self, routes):
        handler = type("IsolatedFakeHandler", (FakeHandler,), {"routes": routes})
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)

    @property
    def url(self):
        return f"http://127.0.0.1:{self.server.server_port}"

    def __enter__(self):
        self.thread.start()
        return self

    def __exit__(self, *_args):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(timeout=2)


class OrionTests(unittest.TestCase):
    def setUp(self):
        TEST_TMP.mkdir(parents=True, exist_ok=True)
        self.root = TEST_TMP / self.id().split(".")[-1]
        if self.root.exists():
            shutil.rmtree(self.root)
        (self.root / "orion" / "reports").mkdir(parents=True)
        (self.root / "orion" / "snapshots").mkdir(parents=True)
        self.config = {
            "enabled": True,
            "project_root": str(self.root),
            "backend_url": "http://127.0.0.1:1",
            "check_timeout_seconds": 0.5,
            "deep_check_timeout_seconds": 1.0,
            "failure_limit": 3,
            "log_tail_lines": 50,
            "log_size_warning_mb": 0.0001,
            "log_size_critical_mb": 5,
            "orion_ram_warning_mb": 1000,
            "process_ram_warning_mb": 100000,
            "cpu_warning_percent": 1000,
            "critical_paths": [],
            "memory_paths": ["data/aester/memory", "data/aester/memory_base"],
            "log_paths": ["data/aester/logs"],
            "extension_ports": {},
            "_orion_dir": str(self.root / "orion"),
            "_config_path": str(self.root / "orion" / "orion_config.json"),
        }

    def tearDown(self):
        if self.root.exists():
            shutil.rmtree(self.root)

    def test_model_checker_detects_simulated_ollama_offline(self):
        routes = {("GET", "/api/brain/models"): (200, {
            "ok": True, "installed_models": ["tiny:latest"],
            "config": {"brains": [{"enabled": True, "provider": "OLLAMA", "model": "tiny:latest"}]},
            "ollama_process": {"online": False},
        })}
        with FakeServer(routes) as server:
            self.config["backend_url"] = server.url
            report = check_models(self.config)
        self.assertEqual(report["status"], "critico")
        self.assertFalse(report["metrics"]["ollama_online"])

    def test_router_contract_and_nonexecuting_test(self):
        routes = {
            ("GET", "/api/brain/status"): (200, {
                "ok": True, "modes": sorted(EXPECTED_MODES),
                "runtime": {"mode": "auto", "stats": {}},
            }),
            ("POST", "/api/brain/test"): (200, {
                "ok": True, "execute": False, "selection": {"brain": "fast"},
            }),
        }
        with FakeServer(routes) as server:
            self.config["backend_url"] = server.url
            report = check_router(self.config)
        self.assertEqual(report["status"], "ok")
        self.assertEqual(report["metrics"]["test_selection"]["brain"], "fast")

    def test_router_reports_high_error_rate(self):
        routes = {("GET", "/api/brain/status"): (200, {
            "ok": True, "modes": sorted(EXPECTED_MODES),
            "runtime": {"mode": "auto", "stats": {"smart": {"calls": 4, "errors": 4, "last_error_type": "timeout"}}},
        })}
        with FakeServer(routes) as server:
            self.config["backend_url"] = server.url
            report = check_router(self.config, include_test=False)
        self.assertEqual(report["status"], "atencion")
        self.assertTrue(report["problems"][0]["posible_conflicto_trabajo_en_curso"])

    def test_log_analyzer_detects_critical_tail(self):
        path = self.root / "data" / "aester" / "logs" / "test.log"
        path.parent.mkdir(parents=True)
        path.write_text("normal\nFATAL unhandled exception\n", encoding="utf-8")
        report = analyze_logs(self.config, explicit_paths=[path])
        self.assertEqual(report["status"], "critico")
        self.assertTrue(report["metrics"]["bounded_tail"])

    def test_memory_auditor_is_read_only_and_detects_corruption(self):
        memory = self.root / "data" / "aester" / "memory"
        memory.mkdir(parents=True)
        broken = memory / "broken.json"
        broken.write_text("{broken", encoding="utf-8")
        before = broken.read_bytes()
        report = audit_memory(self.config)
        self.assertEqual(report["status"], "critico")
        self.assertEqual(before, broken.read_bytes())
        self.assertTrue(report["metrics"]["read_only"])

    def test_config_validator_reports_missing_file(self):
        self.config["critical_paths"] = ["missing.json"]
        report = validate_config(self.config)
        self.assertEqual(report["status"], "critico")

    def test_extension_checker_detects_simulated_backend_down(self):
        with socket.socket() as probe:
            probe.bind(("127.0.0.1", 0))
            unused_port = probe.getsockname()[1]
        self.config["extension_ports"] = {"backend": unused_port}
        report = check_extensions(self.config)
        self.assertEqual(report["status"], "critico")

    def test_performance_reports_orion_resources(self):
        report = check_performance(self.config)
        self.assertIn("orion_rss_mb", report["metrics"])
        self.assertGreaterEqual(report["metrics"]["orion_pid"], 1)

    def test_reporter_writes_json_markdown_and_latest(self):
        report = build_report("prueba", [{"module": "x", "status": "ok", "problems": [], "metrics": {}}])
        paths = write_report(report, self.root / "orion" / "reports")
        self.assertTrue(Path(paths["json"]).exists())
        self.assertTrue(Path(paths["markdown"]).exists())
        self.assertEqual(json.loads(Path(paths["latest"]).read_text(encoding="utf-8"))["estado_general"], "OK")

    def test_repair_only_backs_up_and_proposes(self):
        source = self.root / "source.txt"
        source.write_text("original", encoding="utf-8")
        backup = create_backup(self.config, source, "prueba")
        proposal = suggest_patch(self.config, source, "-original\n+propuesto", "prueba diff")
        self.assertEqual(source.read_text(encoding="utf-8"), "original")
        self.assertTrue(Path(backup["backup"]).exists())
        self.assertFalse(proposal["applied"])

    def test_manual_command_mapping_is_scoped(self):
        self.assertEqual(command_scope("Orion, revisa memoria"), "memory")
        self.assertEqual(command_scope("Orion, revisa modelos"), "models")
        self.assertEqual(command_scope("Orion, revisa extensiones"), "extensions")
        self.assertEqual(command_scope("Orion, revisa n8n y Cloudflare"), "n8n")
        self.assertEqual(command_scope("Orion, busca bugs"), "bugs")
        self.assertEqual(command_scope("Orion, haz inspeccion completa"), "full")

    def test_disabled_config_does_not_start_thread(self):
        config_path = self.root / "orion" / "disabled.json"
        payload = dict(self.config)
        payload["enabled"] = False
        payload.pop("_orion_dir", None)
        payload.pop("_config_path", None)
        config_path.write_text(json.dumps(payload), encoding="utf-8")
        self.assertIsNone(start_orion_background(str(config_path)))

    def test_three_crashes_auto_disable_without_propagation(self):
        state = _load_state(self.config)
        for _ in range(3):
            _record_crash(self.config, RuntimeError("simulado"), state)
        persisted = _load_state(self.config)
        self.assertTrue(persisted["auto_disabled"])
        self.assertEqual(persisted["consecutive_failures"], 3)

    def test_n8n_alerts_require_two_checks_and_respect_cooldown(self):
        self.config["n8n_monitor"] = {"alert_after_consecutive": 2, "alert_cooldown_minutes": 30}
        failing = [{
            "key": "n8n_health", "ok": False, "severity": "critico",
            "evidence": "n8n caido", "probable_cause": "proceso detenido",
            "affected": "n8n", "suggestion": "reiniciar solo n8n", "metrics": {},
        }]
        healthy = [{**failing[0], "ok": True}]
        state = {"alerts": {}}
        started = datetime(2026, 7, 15, 12, 0, tzinfo=timezone.utc)

        first, state = apply_alert_policy(failing, state, self.config, current_time=started)
        self.assertEqual(first["status"], "ok")
        self.assertEqual(first["problems"], [])
        self.assertEqual(first["metrics"]["pending_alerts"], ["n8n_health"])

        second, state = apply_alert_policy(failing, state, self.config, current_time=started + timedelta(minutes=3))
        self.assertEqual(second["status"], "critico")
        self.assertEqual([item["alert_key"] for item in second["problems"]], ["n8n_health"])

        suppressed, state = apply_alert_policy(failing, state, self.config, current_time=started + timedelta(minutes=6))
        self.assertEqual(suppressed["problems"], [])
        self.assertEqual(suppressed["metrics"]["cooldown_suppressed"], ["n8n_health"])

        repeated, state = apply_alert_policy(failing, state, self.config, current_time=started + timedelta(minutes=34))
        self.assertEqual([item["alert_key"] for item in repeated["problems"]], ["n8n_health"])

        _, state = apply_alert_policy(healthy, state, self.config, current_time=started + timedelta(minutes=35))
        after_recovery, _ = apply_alert_policy(failing, state, self.config, current_time=started + timedelta(minutes=36))
        self.assertEqual(after_recovery["problems"], [])
        self.assertEqual(after_recovery["metrics"]["pending_alerts"], ["n8n_health"])

    def test_n8n_database_and_google_probes_are_read_only(self):
        database = self.root / ".n8n" / "database.sqlite"
        database.parent.mkdir(parents=True)
        connection = sqlite3.connect(database)
        try:
            connection.executescript("""
                CREATE TABLE execution_entity (
                    status TEXT, deletedAt TEXT, stoppedAt TEXT, createdAt TEXT
                );
                CREATE TABLE credentials_entity (
                    type TEXT, updatedAt TEXT
                );
            """)
            for _ in range(3):
                connection.execute(
                    "INSERT INTO execution_entity VALUES ('error', NULL, datetime('now'), datetime('now'))"
                )
            for credential_type in (
                "gmailOAuth2", "googleCalendarOAuth2Api", "googleDocsOAuth2Api", "googleDriveOAuth2Api"
            ):
                connection.execute(
                    "INSERT INTO credentials_entity VALUES (?, datetime('now'))", (credential_type,)
                )
            connection.commit()
        finally:
            connection.close()
        env_file = self.root / ".env"
        env_file.write_text("UNRELATED_SECRET=never-read\nAESTER_N8N_GOOGLE_CREDENTIALS_VERIFIED=true\n", encoding="utf-8")
        self.config["n8n_monitor"] = {
            "database_path": str(database), "env_file": str(env_file),
            "absolute_error_threshold": 3, "failure_rate_warning": 0.35,
        }

        executions = _probe_execution_failure_rate(self.config)
        google = _probe_google_credentials(self.config, current_time=datetime.now(timezone.utc))
        self.assertFalse(executions["ok"])
        self.assertEqual(executions["metrics"]["database_mode"], "read_only")
        self.assertTrue(google["ok"])
        self.assertFalse(google["metrics"]["secret_data_read"])
        connection = sqlite3.connect(database)
        try:
            self.assertEqual(connection.execute("SELECT COUNT(*) FROM credentials_entity").fetchone()[0], 4)
        finally:
            connection.close()

    def test_webhook_probe_compares_counter_deltas(self):
        self.config["n8n_monitor"] = {
            "reject_minimum": 3, "reject_ratio_warning": 0.5,
            "downstream_error_minimum": 2, "rate_limited_minimum": 5,
        }
        baseline, snapshot = evaluate_webhook_stats({"accepted": 10, "rejected": 10}, None, self.config)
        self.assertTrue(baseline["ok"])
        self.assertEqual(baseline["metrics"]["traffic_state"], "baseline")

        anomaly, _ = evaluate_webhook_stats({"accepted": 11, "rejected": 14}, snapshot, self.config)
        self.assertFalse(anomaly["ok"])
        self.assertEqual(anomaly["metrics"]["delta"]["accepted"], 1)
        self.assertEqual(anomaly["metrics"]["delta"]["rejected"], 4)

        reset, _ = evaluate_webhook_stats({"accepted": 0, "rejected": 0}, snapshot, self.config)
        self.assertTrue(reset["ok"])
        self.assertTrue(reset["metrics"]["baseline_reset"])

    def test_light_watcher_runs_n8n_monitor_inside_orion(self):
        fake_module = {"module": "n8n_monitor", "status": "ok", "problems": [], "metrics": {"probe_count": 5}}
        with patch("orion_watcher.check_n8n", return_value=fake_module):
            report = run_light_checks(self.config, write=False)
        modules = {item["module"]: item for item in report["modulos"]}
        self.assertIn("n8n_monitor", modules)
        self.assertEqual(modules["n8n_monitor"]["metrics"]["probe_count"], 5)

    def test_production_n8n_monitor_interval_and_alert_policy(self):
        payload = json.loads((ORION_DIR / "orion_config.json").read_text(encoding="utf-8"))
        self.assertEqual(payload["watch_interval_seconds"], 180)
        self.assertEqual(payload["n8n_monitor"]["alert_after_consecutive"], 2)
        self.assertEqual(payload["n8n_monitor"]["alert_cooldown_minutes"], 30)


if __name__ == "__main__":
    unittest.main(verbosity=2)
