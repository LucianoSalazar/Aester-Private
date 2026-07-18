from __future__ import annotations

import io
import json
import sys
import time
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from desktop_app.voice.audio_capture import AudioCapture  # noqa: E402
from desktop_app.voice.stt_debug_log import log_voice_debug  # noqa: E402
from desktop_app.voice.stt_provider import STTProvider  # noqa: E402


def wav_metadata(wav_bytes: bytes) -> dict:
    with wave.open(io.BytesIO(wav_bytes), "rb") as handle:
        frames = handle.getnframes()
        rate = handle.getframerate()
        return {
            "duration_seconds": round(frames / rate, 2) if rate else 0,
            "size_bytes": len(wav_bytes),
            "sample_rate": rate,
            "channels": handle.getnchannels(),
            "sample_width": handle.getsampwidth(),
        }


def main() -> int:
    capture = AudioCapture(sample_rate=16000, channels=1, chunk_size=1024)
    stt = STTProvider(ROOT)
    status = stt.get_status()

    print("Aester STT pipeline test")
    print("Frase sugerida: Hola Aester, me escuchas?")
    print(f"Provider activo: {status.get('active_provider')}")
    print(f"Modelo: {status.get('faster_whisper', {}).get('model')}")
    print("Grabando 5 segundos...")

    started = time.perf_counter()
    wav_bytes = capture.capture_to_wav_bytes(max_seconds=5, silence_timeout_ms=5000)
    metadata = wav_metadata(wav_bytes)
    capture_ms = round((time.perf_counter() - started) * 1000)

    print("Transcribiendo...")
    transcribe_start = time.perf_counter()
    text = ""
    error = ""
    try:
        text = stt.transcribe_bytes(wav_bytes)
    except Exception as exc:
        error = str(exc)[:240]
    transcribe_ms = round((time.perf_counter() - transcribe_start) * 1000)

    result = {
        "ok": bool(text),
        "provider": stt.get_status().get("active_provider"),
        "model": stt.get_status().get("faster_whisper", {}).get("model"),
        "model_source": stt.get_status().get("faster_whisper", {}).get("model_source"),
        "model_loaded": stt.get_status().get("faster_whisper", {}).get("model_loaded"),
        "load_duration_ms": stt.get_status().get("faster_whisper", {}).get("load_duration_ms"),
        "capture_ms": capture_ms,
        "transcription_ms": transcribe_ms,
        "text": text,
        "error": error,
        **metadata,
    }
    log_voice_debug("stt.pipeline_test_done", **result, text_preview=text[:120])
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0 if text else 2


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as exc:
        log_voice_debug("stt.pipeline_test_error", error=str(exc))
        print(json.dumps({"ok": False, "error": str(exc)[:240]}, ensure_ascii=False, indent=2))
        raise SystemExit(1)
