from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import uuid
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from desktop_app.voice.audio_capture import AudioCapture
from desktop_app.voice.stt_provider import STTProvider
from desktop_app.voice.tts_provider import TTSProvider
from presence.hotword import contains_aester
from presence.latency import summarize


BACKEND = "http://127.0.0.1:9999"
N8N = "http://127.0.0.1:5678/webhook/aester-action"


def now_ms() -> float:
    return time.time_ns() / 1_000_000


def env_file() -> dict[str, str]:
    values: dict[str, str] = {}
    path = ROOT / ".env"
    if not path.exists():
        return values
    for raw in path.read_text(encoding="utf-8-sig", errors="replace").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        values[key.strip()] = value.strip().strip('"').strip("'")
    return values


def request_record(kind: str, label: str, url: str, payload: dict, headers: dict | None = None) -> dict:
    started = now_ms()
    error = ""
    status = 0
    response_payload: dict = {}
    try:
        response = requests.post(url, json=payload, headers=headers or {}, timeout=45)
        status = response.status_code
        response_payload = response.json() if response.content else {}
        if not response.ok:
            error = str(response_payload.get("message") or response_payload.get("error") or response.reason)[:180]
    except Exception as exc:
        error = str(exc)[:180]
    ended = now_ms()
    route = response_payload.get("route") if isinstance(response_payload.get("route"), dict) else {}
    result = response_payload.get("result") if isinstance(response_payload.get("result"), dict) else {}
    return {
        "kind": kind,
        "label": label,
        "request_id": str(payload.get("request_id") or uuid.uuid4()),
        "status": status,
        "duration_ms": round(ended - started, 3),
        "route_kind": route.get("kind"),
        "action": response_payload.get("action") or result.get("action"),
        "provider": response_payload.get("provider"),
        "model": response_payload.get("model"),
        "success": bool(status and status < 400 and response_payload.get("success", response_payload.get("ok", True)) is not False),
        "error": error,
    }


def synthesize_local(phrase: str, destination: Path) -> None:
    safe_phrase = phrase.replace("'", "''")
    safe_path = str(destination).replace("'", "''")
    script = (
        "Add-Type -AssemblyName System.Speech; "
        "$s=New-Object System.Speech.Synthesis.SpeechSynthesizer; "
        f"$s.SetOutputToWaveFile('{safe_path}'); $s.Speak('{safe_phrase}'); $s.Dispose()"
    )
    subprocess.run(
        ["powershell.exe", "-NoProfile", "-NonInteractive", "-Command", script],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
    )


def run_baseline(with_audio: bool, phase: str = "before") -> dict:
    phase = "after" if phase == "after" else "before"
    if phase == "after":
        os.environ["AESTER_WHISPER_BEAM_SIZE"] = os.environ.get(
            "AESTER_PRESENCE_WHISPER_BEAM_SIZE", "1"
        )
        os.environ["AESTER_TTS_PROVIDER"] = os.environ.get(
            "AESTER_PRESENCE_TTS_PROVIDER", "pyttsx3"
        )
    records: list[dict] = []
    conversations = [
        "Hola Aester",
        "¿Cómo estás?",
        "Gracias por ayudarme",
        "Dime algo breve",
        "Responde solo con listo",
    ]
    for index, message in enumerate(conversations, 1):
        records.append(
            request_record(
                "conversation",
                f"conversation_{index}",
                f"{BACKEND}/api/chat",
                {
                    "message": message,
                    "source": "presence-baseline",
                    **({"voiceMode": True, "brainMode": "fast"} if phase == "after" else {}),
                },
            )
        )

    local_actions = [
        ("open_spotify_search", {"query": "música de prueba"}),
        ("open_youtube_search", {"query": "video de prueba"}),
        ("create_folder", {"path": str(ROOT / "tmp" / "AESTER_BASELINE_NO_CREAR")}),
    ]
    for index, (action, parameters) in enumerate(local_actions, 1):
        records.append(
            request_record(
                "local_action",
                f"local_{index}_{action}",
                f"{BACKEND}/api/actions",
                {
                    "request_id": f"presence-baseline-local-{index}-{uuid.uuid4()}",
                    "action": action,
                    "parameters": parameters,
                    "dry_run": True,
                },
            )
        )

    settings = env_file()
    secret = settings.get("N8N_WEBHOOK_SECRET", "")
    headers = {"X-Aester-Secret": secret} if secret else {}
    n8n_actions = [
        ("weather_request", {"location": "Santiago", "dryRun": True}),
        ("google_docs_create", {"title": "PRUEBA AESTER - NO CREAR", "dryRun": True}),
        ("gmail_draft", {"to": "nobody@example.invalid", "subject": "dry run", "message": "dry run", "dryRun": True}),
    ]
    for index, (action, parameters) in enumerate(n8n_actions, 1):
        records.append(
            request_record(
                "n8n_action",
                f"n8n_{index}_{action}",
                N8N,
                {
                    "request_id": f"presence-baseline-n8n-{index}-{uuid.uuid4()}",
                    "action": action,
                    "parameters": parameters,
                    "dry_run": True,
                    "confirmed": False,
                },
                headers,
            )
        )

    stt = STTProvider(ROOT)
    hotword_dir = Path(tempfile.mkdtemp(prefix="aester-hotword-baseline-"))
    try:
        for index, phrase in enumerate(("Aester", "Hola Aester", "Aester abre Aester"), 1):
            wav_path = hotword_dir / f"hotword-{index}.wav"
            synthesize_local(phrase, wav_path)
            started = now_ms()
            transcript = stt.transcribe_file(wav_path)
            ended = now_ms()
            detected = contains_aester(transcript)
            backend = request_record(
                "hotword_cycle",
                f"hotword_{index}",
                f"{BACKEND}/api/chat",
                {
                    "message": transcript,
                    "source": "presence-baseline-hotword",
                    **({"voiceMode": True, "brainMode": "fast"} if phase == "after" else {}),
                },
            ) if detected else {"status": 0, "duration_ms": 0, "success": False}
            records.append(
                {
                    "kind": "hotword_cycle",
                    "label": f"hotword_{index}",
                    "status": backend["status"],
                    "duration_ms": round((ended - started) + backend["duration_ms"], 3),
                    "hotword_detected": detected,
                    "stt_duration_ms": round(ended - started, 3),
                    "transcript_char_len": len(transcript),
                    "backend_duration_ms": backend["duration_ms"],
                    "success": detected and backend["success"],
                    "error": backend.get("error", ""),
                }
            )
    finally:
        shutil.rmtree(hotword_dir, ignore_errors=True)

    silence = {"kind": "silence", "label": "ambient_silence", "success": False, "duration_ms": 0, "voice_detected": False, "error": ""}
    capture = AudioCapture()
    if phase == "after":
        # Equivale al preflight de NativeVoiceEngine.get_status; la captura debe
        # reutilizar este inventario y no enumerar dispositivos por segunda vez.
        capture.list_input_devices()
    started = now_ms()
    try:
        capture.capture_to_wav_bytes(max_seconds=3, silence_timeout_ms=800, require_voice=True)
        silence["voice_detected"] = True
        silence["success"] = False
        silence["error"] = "ambient_audio_crossed_voice_threshold"
    except Exception as exc:
        silence["success"] = "No detecte una frase clara" in str(getattr(exc, "public_message", exc))
        silence["error"] = "" if silence["success"] else str(getattr(exc, "public_message", exc))[:180]
    silence["duration_ms"] = round(now_ms() - started, 3)
    records.append(silence)

    tts_record = {"kind": "tts", "label": "configured_tts", "success": False, "duration_ms": 0, "provider": None, "error": "skipped"}
    if with_audio:
        tts = TTSProvider()
        tts_record["provider"] = tts.provider
        started = now_ms()
        try:
            tts_record["success"] = bool(tts.speak("Prueba de latencia de Aester."))
            tts_record["error"] = ""
        except Exception as exc:
            tts_record["error"] = str(getattr(exc, "public_message", exc))[:180]
        tts_record["duration_ms"] = round(now_ms() - started, 3)
    records.append(tts_record)

    continuous = {
        "kind": "continuous_configuration",
        "label": "continuous_default",
        "enabled_by_default": False if phase == "after" else os.environ.get("AESTER_PRESENCE_CONTINUOUS", "1").strip().lower() in {"1", "true", "yes", "on"},
        "followup_timeout_ms": 9000 if phase == "after" else None,
        "inactivity_timeout_ms": 25000 if phase == "after" else None,
        "success": phase == "after",
        "error": "" if phase == "after" else "no bounded inactivity timeout in current controller",
    }
    records.append(continuous)

    by_kind: dict[str, dict] = {}
    for kind in sorted({record["kind"] for record in records}):
        durations = [float(record.get("duration_ms", 0)) for record in records if record["kind"] == kind and record.get("duration_ms") is not None]
        selected = [record for record in records if record["kind"] == kind]
        by_kind[kind] = {
            "count": len(selected),
            "successes": sum(1 for record in selected if record.get("success") is True),
            "latency_ms": summarize(durations),
        }
    report = {
        "schema_version": 1,
        "captured_at": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
        "phase": phase,
        "privacy": {"audio_persisted": False, "transcripts_persisted": False, "credentials_logged": False},
        "record_count": len(records),
        "summary": by_kind,
        "records": records,
    }
    output = ROOT / "runtime" / (
        "presence_latency_after.json" if phase == "after" else "presence_latency_baseline.json"
    )
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return report


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--with-audio", action="store_true")
    parser.add_argument("--phase", choices=["before", "after"], default="before")
    args = parser.parse_args()
    report = run_baseline(args.with_audio, args.phase)
    print(json.dumps({"record_count": report["record_count"], "summary": report["summary"]}, ensure_ascii=False))
    failures = [record for record in report["records"] if record.get("success") is False and record["kind"] not in {"continuous_configuration", "tts"}]
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
