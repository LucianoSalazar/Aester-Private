from __future__ import annotations

import hashlib
import json
import os
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

import psutil


ROOT = Path(__file__).resolve().parents[1]
TASK_NAME = "Aester Presence"
LOG = ROOT / "logs" / "presence" / "aester_presence.log"
CREATE_NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0)


def task_xml() -> str:
    result = subprocess.run(
        ["schtasks.exe", "/Query", "/TN", TASK_NAME, "/XML"],
        capture_output=True,
        text=True,
        errors="replace",
        timeout=15,
        creationflags=CREATE_NO_WINDOW,
    )
    if result.returncode != 0:
        raise RuntimeError("No se pudo consultar la tarea Aester Presence")
    return result.stdout


def task_is_enabled() -> bool:
    result = subprocess.run(
        [
            "powershell.exe",
            "-NoProfile",
            "-NonInteractive",
            "-Command",
            f"(Get-ScheduledTask -TaskName '{TASK_NAME}').Settings.Enabled",
        ],
        capture_output=True,
        text=True,
        errors="replace",
        timeout=15,
        creationflags=CREATE_NO_WINDOW,
    )
    return result.returncode == 0 and result.stdout.strip().casefold() == "true"


def launch_and_retire() -> dict:
    env = os.environ.copy()
    env["QT_QPA_PLATFORM"] = "offscreen"
    process = subprocess.run(
        [sys.executable, "aester_presence.py", "--skip-services", "--retire-after", "2"],
        cwd=ROOT,
        env=env,
        capture_output=True,
        text=True,
        errors="replace",
        timeout=35,
        creationflags=CREATE_NO_WINDOW,
    )
    remaining = []
    for candidate in psutil.process_iter(["pid", "cmdline"]):
        try:
            command = " ".join(candidate.info.get("cmdline") or []).lower()
            if "aester_presence.py" in command:
                remaining.append(candidate.info["pid"])
        except (psutil.Error, OSError):
            continue
    return {
        "exit_code": process.returncode,
        "remaining_presence_pids": remaining,
        "stderr": process.stderr.strip()[:300],
        "passed": process.returncode == 0 and not remaining,
    }


def run(output: Path) -> dict:
    before = task_xml()
    log_offset = LOG.stat().st_size if LOG.exists() else 0
    first = launch_and_retire()
    second = launch_and_retire()
    after = task_xml()
    new_log = ""
    if LOG.exists():
        with LOG.open("rb") as handle:
            handle.seek(min(log_offset, LOG.stat().st_size))
            new_log = handle.read().decode("utf-8", errors="replace")
    task_unchanged = hashlib.sha256(before.encode()).hexdigest() == hashlib.sha256(after.encode()).hexdigest()
    task_enabled = task_is_enabled()
    checks = {
        "ctrl_alt_a_registered": "hotkey.registered=True shortcut=Ctrl+Alt+A" in new_log,
        "ctrl_alt_m_registered": "hotkey.registered=True shortcut=Ctrl+Alt+M" in new_log,
        "shutting_down_observed": "presence.state=SHUTTING_DOWN" in new_log,
        "exit_observed": new_log.count("presence.exit") >= 2,
        "scheduled_task_enabled": task_enabled,
        "scheduled_task_xml_unchanged": task_unchanged,
        "first_retire": first["passed"],
        "manual_reopen_then_retire": second["passed"],
    }
    report = {
        "test": "presence_controls_and_retire_real_process",
        "completed_at": datetime.now(timezone.utc).isoformat(),
        "task_name": TASK_NAME,
        "checks": checks,
        "first_run": first,
        "second_run": second,
        "passed": all(checks.values()),
    }
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    return report


if __name__ == "__main__":
    result = run(ROOT / "runtime" / "presence_controls_validation.json")
    print(json.dumps(result, ensure_ascii=False))
    raise SystemExit(0 if result["passed"] else 1)
