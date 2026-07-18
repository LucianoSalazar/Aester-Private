from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import sys
import tempfile
import time

import requests


ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
os.environ.setdefault("AESTER_TTS_PROVIDER", "kokoro")
os.environ.setdefault("AESTER_WHISPER_MODEL", "base")
os.environ.setdefault("AESTER_WHISPER_MODEL_PATH", str(ROOT / "desktop_app" / "models" / "faster-whisper-base"))
os.environ.setdefault("AESTER_WHISPER_DEVICE", "cpu")
os.environ.setdefault("AESTER_WHISPER_COMPUTE_TYPE", "int8")
os.environ.setdefault("AESTER_WHISPER_VAD", "true")
os.environ["AESTER_WHISPER_BEAM_SIZE"] = "1"

from desktop_app.voice.stt_provider import STTProvider  # noqa: E402
from desktop_app.voice.tts_provider import TTSProvider  # noqa: E402


def elapsed_ms(start: float) -> float:
    return round((time.perf_counter() - start) * 1000, 1)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", type=Path)
    parser.add_argument("--backend", default="http://127.0.0.1:9999")
    args = parser.parse_args()

    tts = TTSProvider()
    stt = STTProvider(ROOT)
    input_path = Path(tempfile.gettempdir()) / "aester_phase5_input.wav"
    output_path = Path(tempfile.gettempdir()) / "aester_phase5_output.wav"

    started = time.perf_counter()
    input_text = "Responde solo con listo."
    tts._kokoro_worker.synthesize(input_text, input_path, tts.kokoro_voice, 1.0, timeout=90)
    kokoro_cold_ms = elapsed_ms(started)
    wav_bytes = input_path.read_bytes()

    started = time.perf_counter()
    cold_transcript = stt.transcribe_bytes(wav_bytes)
    stt_cold_ms = elapsed_ms(started)
    started = time.perf_counter()
    transcript = stt.transcribe_bytes(wav_bytes)
    stt_warm_ms = elapsed_ms(started)

    started = time.perf_counter()
    response = requests.post(
        f"{args.backend.rstrip('/')}/api/chat",
        json={"message": transcript or input_text, "source": "phase5-offline-benchmark"},
        timeout=45,
    )
    backend_ms = elapsed_ms(started)
    response.raise_for_status()
    payload = response.json()
    text = str(payload.get("spokenResponse") or payload.get("texto") or payload.get("text") or payload.get("response") or "Listo.")

    started = time.perf_counter()
    tts_result = tts._kokoro_worker.synthesize(text[:240], output_path, tts.kokoro_voice, 1.0, timeout=45)
    tts_warm_ms = elapsed_ms(started)
    total_ms = round(stt_warm_ms + backend_ms + tts_warm_ms, 1)

    report = {
        "ok": True,
        "method": "offline_local_audio_no_playback",
        "input_text": input_text,
        "cold_transcript": cold_transcript,
        "transcript": transcript,
        "response_preview": text[:120],
        "latency_ms": {
            "kokoro_cold_preload_and_synthesis": kokoro_cold_ms,
            "stt_cold": stt_cold_ms,
            "stt_warm": stt_warm_ms,
            "backend_router_and_brain": backend_ms,
            "kokoro_warm_to_audio_ready": tts_warm_ms,
            "end_of_speech_to_audio_ready_warm": total_ms,
        },
        "tts": {"provider": "kokoro", "voice": tts.kokoro_voice, "samples": tts_result.get("samples"), "sample_rate": tts_result.get("sample_rate")},
        "stt": stt.get_status(),
        "audio_persisted": False,
    }
    body = json.dumps(report, ensure_ascii=False, indent=2) + "\n"
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(body, encoding="utf-8")
    print(body, end="")
    input_path.unlink(missing_ok=True)
    output_path.unlink(missing_ok=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
