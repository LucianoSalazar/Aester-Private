from __future__ import annotations

import argparse
import hashlib
import json
import wave
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
from openwakeword.model import Model


ROOT = Path(__file__).resolve().parents[1]


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def read_pcm(path: Path) -> np.ndarray:
    with wave.open(str(path), "rb") as handle:
        if (handle.getnchannels(), handle.getframerate(), handle.getsampwidth()) != (1, 16_000, 2):
            raise RuntimeError(f"Formato inválido: {path}")
        return np.frombuffer(handle.readframes(handle.getnframes()), dtype=np.int16)


def stream_score(model: Model, samples: np.ndarray, threshold: float, confirmation_frames: int) -> tuple[float, bool]:
    model.reset()
    for _ in range(20):
        model.predict(np.zeros(1280, dtype=np.int16))
    scores: list[float] = []
    for start in range(0, samples.shape[0], 1280):
        frame = samples[start : start + 1280]
        if frame.shape[0] < 1280:
            frame = np.pad(frame, (0, 1280 - frame.shape[0]))
        prediction = model.predict(frame)
        scores.extend(float(value) for value in prediction.values())
    consecutive = 0
    detected = False
    for score in scores:
        consecutive = consecutive + 1 if score >= threshold else 0
        if consecutive >= confirmation_frames:
            detected = True
            break
    return max(scores, default=0.0), detected


def main() -> int:
    parser = argparse.ArgumentParser(description="Valida aester.onnx mediante inferencia streaming real.")
    parser.add_argument("--model-dir", type=Path, default=ROOT / "presence" / "models")
    parser.add_argument(
        "--dataset-dir",
        type=Path,
        default=ROOT / "tmp" / "hotword_training" / "kokoro_dataset",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=ROOT / "runtime" / "presence_hotword_streaming_validation.json",
    )
    args = parser.parse_args()
    model_dir = args.model_dir.resolve()
    dataset_dir = args.dataset_dir.resolve()
    output_path = args.output.resolve()
    model_path = model_dir / "aester.onnx"
    metadata = json.loads((model_dir / "aester.training.json").read_text(encoding="utf-8"))
    threshold = float(metadata["validation"]["threshold"])
    confirmation_frames = int(metadata["validation"].get("confirmation_frames", 2))
    model = Model(
        wakeword_models=[str(model_path)],
        inference_framework="onnx",
        melspec_model_path=str(model_dir / "melspectrogram.onnx"),
        embedding_model_path=str(model_dir / "embedding_model.onnx"),
    )

    cases: list[dict] = []
    for label, split in ((1, "positive_test"), (0, "negative_test")):
        for path in sorted((dataset_dir / split).glob("*.wav")):
            score, detected = stream_score(
                model, read_pcm(path), threshold, confirmation_frames
            )
            cases.append(
                {
                    "file": path.name,
                    "expected": "positive" if label else "negative",
                    "score": round(score, 8),
                    "detected": detected,
                    "passed": detected == bool(label),
                }
            )
    positives = [item for item in cases if item["expected"] == "positive"]
    negatives = [item for item in cases if item["expected"] == "negative"]
    positive_scores = np.array([item["score"] for item in positives], dtype=np.float64)
    negative_scores = np.array([item["score"] for item in negatives], dtype=np.float64)
    evidence = {
        "test": "openwakeword_streaming_unseen_voices",
        "completed_at_utc": datetime.now(timezone.utc).isoformat(),
        "audio_local_only": True,
        "model": str(model_path.relative_to(ROOT)),
        "model_sha256": sha256(model_path),
        "threshold": threshold,
        "confirmation_frames": confirmation_frames,
        "method": (
            "fresh Model.reset + 20 silent warm-up frames per 2 s clip; "
            "1280 PCM16 samples (80 ms) per predict call; detection requires "
            f"{confirmation_frames} consecutive frames above threshold"
        ),
        "positive_count": len(positives),
        "negative_count": len(negatives),
        "recall": round(sum(item["detected"] for item in positives) / len(positives), 6),
        "false_positive_rate": round(sum(item["detected"] for item in negatives) / len(negatives), 6),
        "positive_score": {
            "min": round(float(positive_scores.min()), 8),
            "median": round(float(np.median(positive_scores)), 8),
            "max": round(float(positive_scores.max()), 8),
        },
        "negative_score": {
            "min": round(float(negative_scores.min()), 8),
            "median": round(float(np.median(negative_scores)), 8),
            "max": round(float(negative_scores.max()), 8),
        },
        "passed": all(item["passed"] for item in cases),
        "cases": cases,
    }
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(evidence, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({key: evidence[key] for key in (
        "model_sha256", "threshold", "positive_count", "negative_count",
        "recall", "false_positive_rate", "positive_score", "negative_score", "passed"
    )}, ensure_ascii=False))
    return 0 if evidence["passed"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
