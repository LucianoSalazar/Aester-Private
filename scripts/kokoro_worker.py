"""Persistent local JSONL worker for Kokoro synthesis."""

from __future__ import annotations

import json
import os
from pathlib import Path
import sys

import numpy as np
import soundfile as sf
from kokoro import KPipeline


def emit(payload: dict) -> None:
    print(json.dumps(payload, ensure_ascii=False), flush=True)


def main() -> int:
    language = os.environ.get("AESTER_KOKORO_LANGUAGE", "e") or "e"
    pipeline = KPipeline(lang_code=language, repo_id="hexgrad/Kokoro-82M")
    emit({"type": "ready", "provider": "kokoro", "language": language})
    for line in sys.stdin:
        try:
            request = json.loads(line)
            request_id = str(request.get("id") or "")
            text = str(request.get("text") or "").strip()
            output = Path(str(request.get("output") or ""))
            voice = str(request.get("voice") or "em_alex")
            speed = float(request.get("speed") or 1.0)
            if not text or not output:
                raise ValueError("text and output are required")
            chunks = []
            for _graphemes, _phonemes, audio in pipeline(text, voice=voice, speed=speed, split_pattern=r"\n+"):
                chunks.append(np.asarray(audio, dtype=np.float32))
            if not chunks:
                raise RuntimeError("kokoro produced no audio")
            output.parent.mkdir(parents=True, exist_ok=True)
            audio = np.concatenate(chunks)
            sf.write(str(output), audio, 24000, subtype="PCM_16")
            emit({"type": "result", "id": request_id, "ok": True, "samples": int(audio.size), "sample_rate": 24000})
        except Exception as exc:
            emit({"type": "result", "id": str(locals().get("request_id", "")), "ok": False, "error": str(exc)[:500]})
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
