"""Local interview transcription entrypoint for the Phase 6 tool registry."""

from __future__ import annotations

import json
import os
from pathlib import Path
import sys
import time


ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

os.environ["AESTER_WHISPER_PRELOAD"] = "0"
os.environ.setdefault("AESTER_WHISPER_BEAM_SIZE", "1")

from desktop_app.voice.stt_provider import FasterWhisperSTTProvider  # noqa: E402


def main() -> int:
    if len(sys.argv) != 2:
        print(json.dumps({"ok": False, "error": "usage: transcribe_interview.py AUDIO"}))
        return 2
    audio = Path(sys.argv[1]).expanduser().resolve()
    if not audio.is_file():
        print(json.dumps({"ok": False, "error": "audio_not_found"}))
        return 2
    started = time.perf_counter()
    provider = FasterWhisperSTTProvider()
    transcript = provider.transcribe_file(audio)
    payload = {
        "ok": True,
        "provider": "faster_whisper",
        "model": provider.model_name,
        "device": provider.device,
        "compute_type": provider.compute_type,
        "audio_path": str(audio),
        "audio_modified": False,
        "transcript": transcript,
        "elapsed_ms": round((time.perf_counter() - started) * 1000, 1),
    }
    print(json.dumps(payload, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
