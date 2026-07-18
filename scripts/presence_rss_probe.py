from __future__ import annotations

import argparse
import json
import statistics
import time
from datetime import datetime, timezone
from pathlib import Path

import psutil


ROOT = Path(__file__).resolve().parents[1]


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def is_presence_process(process: psutil.Process) -> bool:
    try:
        command = process.cmdline()
    except (psutil.Error, OSError):
        return False
    return any(Path(part.strip('"')).name.lower() == "aester_presence.py" for part in command)


def find_presence_process(pid: int | None) -> psutil.Process:
    if pid is not None:
        process = psutil.Process(pid)
        if not is_presence_process(process):
            raise RuntimeError(f"PID {pid} no ejecuta aester_presence.py")
        return process

    matches: list[psutil.Process] = []
    for process in psutil.process_iter(["pid"]):
        if is_presence_process(process):
            matches.append(process)
    if len(matches) != 1:
        pids = [process.pid for process in matches]
        raise RuntimeError(
            "Se esperaba exactamente un proceso aester_presence.py; "
            f"se encontraron {len(matches)}: {pids}"
        )
    return matches[0]


def process_identity(process: psutil.Process) -> tuple[float, dict]:
    create_time = process.create_time()
    identity = {
        "pid": process.pid,
        "name": process.name(),
        "executable": process.exe(),
        "command_line": process.cmdline(),
        "create_time_utc": datetime.fromtimestamp(create_time, timezone.utc).isoformat(),
    }
    return create_time, identity


def write_report(path: Path, report: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def wait_for_presence(timeout_seconds: float = 30.0) -> psutil.Process:
    deadline = time.monotonic() + timeout_seconds
    while True:
        try:
            return find_presence_process(None)
        except RuntimeError:
            if time.monotonic() >= deadline:
                raise
            time.sleep(0.5)


def measure(
    process: psutil.Process,
    duration_seconds: float,
    sample_seconds: float,
    output_path: Path | None = None,
    follow_restarts: bool = False,
) -> dict:
    create_time, identity = process_identity(process)
    identities = [identity]
    physical_bytes = psutil.virtual_memory().total
    started_at = utc_now()
    started = time.monotonic()
    next_sample = started
    samples: list[dict] = []

    while True:
        now = time.monotonic()
        if now >= next_sample:
            if not process.is_running() or process.create_time() != create_time:
                if not follow_restarts:
                    raise RuntimeError("El proceso objetivo terminó o el PID fue reutilizado")
                process = wait_for_presence()
                create_time, identity = process_identity(process)
                if identity["pid"] != identities[-1]["pid"] or identity["create_time_utc"] != identities[-1]["create_time_utc"]:
                    identities.append(identity)
            rss_bytes = process.memory_info().rss
            samples.append(
                {
                    "elapsed_seconds": round(now - started, 3),
                    "pid": process.pid,
                    "rss_mib": round(rss_bytes / (1024 * 1024), 3),
                    "rss_percent_of_physical_ram": round(rss_bytes / physical_bytes * 100, 4),
                }
            )
            if output_path:
                checkpoint = {
                    "metric": "resident_set_size_of_aester_presence_process_only",
                    "completed": False,
                    "target_instances": identities,
                    "sample_count": len(samples),
                    "samples": samples,
                }
                write_report(output_path, checkpoint)
            next_sample += sample_seconds
        if now - started >= duration_seconds:
            break
        time.sleep(min(0.25, max(0.01, next_sample - time.monotonic())))

    observed = time.monotonic() - started
    values = [sample["rss_mib"] for sample in samples]
    return {
        "metric": "resident_set_size_of_aester_presence_process_only",
        "method": "psutil.Process(pid).memory_info().rss; excludes child processes, virtual memory, and system usage; every PID is validated by exact aester_presence.py command",
        "completed": True,
        "follow_restarts": follow_restarts,
        "target_instances": identities,
        "restart_count_observed": len(identities) - 1,
        "host": {
            "physical_ram_bytes": physical_bytes,
            "physical_ram_mib": round(physical_bytes / (1024 * 1024), 3),
        },
        "started_at_utc": started_at,
        "finished_at_utc": utc_now(),
        "duration_requested_seconds": duration_seconds,
        "duration_observed_seconds": round(observed, 3),
        "sample_interval_seconds": sample_seconds,
        "sample_count": len(samples),
        "rss_mib": {
            "min": round(min(values), 3),
            "max": round(max(values), 3),
            "average": round(statistics.fmean(values), 3),
            "median": round(statistics.median(values), 3),
            "first": round(values[0], 3),
            "last": round(values[-1], 3),
        },
        "samples": samples,
    }


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Mide el RSS del proceso real aester_presence.py, sin sumar hijos."
    )
    parser.add_argument("--pid", type=int)
    parser.add_argument("--duration", type=float, default=900.0)
    parser.add_argument("--sample", type=float, default=10.0)
    parser.add_argument("--follow-restarts", action="store_true")
    parser.add_argument(
        "--output",
        type=Path,
        default=ROOT / "runtime" / "presence_rss_15m.json",
    )
    args = parser.parse_args()
    duration = max(1.0, args.duration)
    sample = max(0.5, min(args.sample, duration))
    report = measure(
        find_presence_process(args.pid),
        duration,
        sample,
        output_path=args.output,
        follow_restarts=args.follow_restarts,
    )
    write_report(args.output, report)
    print(json.dumps({"output": str(args.output), **report["rss_mib"]}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
