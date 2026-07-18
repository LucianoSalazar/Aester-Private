"""Validate the complete Phase 5 activation phrase without retaining audio."""

from __future__ import annotations

import audioop
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import wave
from datetime import datetime, timezone

import numpy as np
from openwakeword.model import Model

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from desktop_app.voice.stt_provider import FasterWhisperSTTProvider
from presence.hotword import contains_verified_activation


MODEL_DIR = ROOT / "presence" / "models"
ACTIVATION_PHRASE = "Aester, te necesito"


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def synthesize(output: Path) -> dict:
    python = ROOT / "tmp" / "hotword_training" / "kokoro_env" / "Scripts" / "python.exe"
    worker = ROOT / "scripts" / "kokoro_worker.py"
    process = subprocess.Popen(
        [str(python), str(worker)],
        cwd=str(ROOT),
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
        env={**os.environ, "PYTHONUTF8": "1"},
    )
    try:
        ready = json.loads(process.stdout.readline())
        if ready.get("type") != "ready":
            raise RuntimeError(f"Kokoro worker did not become ready: {ready}")
        request = {
            "id": "phase5-activation",
            "text": ACTIVATION_PHRASE + ".",
            "output": str(output),
            "voice": "em_alex",
            "speed": 1.0,
        }
        process.stdin.write(json.dumps(request, ensure_ascii=False) + "\n")
        process.stdin.flush()
        result = json.loads(process.stdout.readline())
        if not result.get("ok"):
            raise RuntimeError(result.get("error") or "Kokoro synthesis failed")
        return result
    finally:
        process.terminate()
        try:
            process.wait(timeout=5)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait(timeout=5)


def resample_16khz(source: Path, destination: Path) -> np.ndarray:
    with wave.open(str(source), "rb") as handle:
        channels = handle.getnchannels()
        width = handle.getsampwidth()
        rate = handle.getframerate()
        pcm = handle.readframes(handle.getnframes())
    if channels != 1 or width != 2:
        raise RuntimeError(f"Unexpected Kokoro WAV format: channels={channels}, width={width}")
    converted, _state = audioop.ratecv(pcm, width, channels, rate, 16_000, None)
    with wave.open(str(destination), "wb") as handle:
        handle.setnchannels(1)
        handle.setsampwidth(2)
        handle.setframerate(16_000)
        handle.writeframes(converted)
    return np.frombuffer(converted, dtype=np.int16)


def detect_openwakeword(samples: np.ndarray, threshold: float = 0.9, frames: int = 4) -> tuple[float, bool]:
    model = Model(
        wakeword_models=[str(MODEL_DIR / "aester.onnx")],
        inference_framework="onnx",
        melspec_model_path=str(MODEL_DIR / "melspectrogram.onnx"),
        embedding_model_path=str(MODEL_DIR / "embedding_model.onnx"),
    )
    model.reset()
    for _ in range(20):
        model.predict(np.zeros(1280, dtype=np.int16))
    scores: list[float] = []
    for start in range(0, samples.shape[0], 1280):
        frame = samples[start : start + 1280]
        if frame.shape[0] < 1280:
            frame = np.pad(frame, (0, 1280 - frame.shape[0]))
        scores.extend(float(value) for value in model.predict(frame).values())
    consecutive = 0
    detected = False
    for score in scores:
        consecutive = consecutive + 1 if score >= threshold else 0
        if consecutive >= frames:
            detected = True
            break
    return max(scores, default=0.0), detected


def main() -> int:
    output = ROOT / "logs" / "phase5_activation_phrase_validation.json"
    os.environ["AESTER_WHISPER_PRELOAD"] = "0"
    os.environ["AESTER_WHISPER_BEAM_SIZE"] = "1"
    started = time.perf_counter()
    with tempfile.TemporaryDirectory(prefix="aester-phase5-") as directory:
        temp = Path(directory)
        kokoro_wav = temp / "activation-24k.wav"
        whisper_wav = temp / "activation-16k.wav"
        synthesis = synthesize(kokoro_wav)
        samples = resample_16khz(kokoro_wav, whisper_wav)
        score, acoustic_detected = detect_openwakeword(samples)
        transcript = FasterWhisperSTTProvider().transcribe_file(whisper_wav)
        phrase_verified = contains_verified_activation(transcript, ACTIVATION_PHRASE)
        duration_seconds = round(samples.shape[0] / 16_000, 3)
    evidence = {
        "test": "phase5_complete_activation_phrase_local_e2e",
        "completed_at_utc": datetime.now(timezone.utc).isoformat(),
        "audio_local_only": True,
        "audio_retained": False,
        "generated_phrase": ACTIVATION_PHRASE,
        "voice": "em_alex",
        "duration_seconds": duration_seconds,
        "model": "presence/models/aester.onnx",
        "model_sha256": sha256(MODEL_DIR / "aester.onnx"),
        "threshold": 0.9,
        "confirmation_frames": 4,
        "max_openwakeword_score": round(score, 8),
        "acoustic_detected": acoustic_detected,
        "whisper_transcript": transcript,
        "activation_phrase_verified": phrase_verified,
        "synthesis": {
            "sample_rate": synthesis.get("sample_rate"),
            "samples": synthesis.get("samples"),
        },
        "elapsed_ms": round((time.perf_counter() - started) * 1000, 1),
        "passed": bool(acoustic_detected and phrase_verified),
    }
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(evidence, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(evidence, ensure_ascii=False))
    return 0 if evidence["passed"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
