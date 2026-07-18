from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np
import onnxruntime as ort


ROOT = Path(__file__).resolve().parents[1]


def scores(session, path: Path) -> np.ndarray:
    payload = np.load(path)
    features = payload[payload.files[0]].astype(np.float32)
    return session.run(None, {session.get_inputs()[0].name: features})[0].reshape(-1)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--threshold", type=float, default=0.998)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    model = ROOT / "presence" / "models" / "aester.onnx"
    cache = ROOT / "tmp" / "hotword_training" / "feature_cache"
    session = ort.InferenceSession(str(model), providers=["CPUExecutionProvider"])
    positive = scores(session, cache / "stream_positive_test_aug1.npz")
    negative = scores(session, cache / "stream_negative_test_aug1.npz")
    background = scores(session, cache / "stream_background_test_200.npz")
    real_payload = np.load(ROOT / "tmp" / "hotword_training" / "real_voice_features.npz")
    real = session.run(None, {session.get_inputs()[0].name: real_payload["embeddings"].astype(np.float32)})[0].reshape(-1)
    report = {
        "ok": True,
        "threshold": args.threshold,
        "synthetic_positive_recall": round(float((positive >= args.threshold).mean()), 6),
        "synthetic_negative_false_positive_rate": round(float((negative >= args.threshold).mean()), 6),
        "background_false_positive_rate": round(float((background >= args.threshold).mean()), 6),
        "real_voice_all_recall": round(float((real >= args.threshold).mean()), 6),
        "real_voice_holdout_last10_recall": round(float((real[-10:] >= args.threshold).mean()), 6),
        "positive_score_max": float(positive.max()),
        "negative_score_max": float(negative.max()),
        "background_score_max": float(background.max()),
    }
    body = json.dumps(report, ensure_ascii=False, indent=2) + "\n"
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(body, encoding="utf-8")
    print(body, end="")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
