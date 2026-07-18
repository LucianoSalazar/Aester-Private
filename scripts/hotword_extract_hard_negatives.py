from __future__ import annotations

import argparse
import hashlib
import json
import shutil
import wave
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import onnxruntime as ort
from openwakeword.utils import AudioFeatures

from hotword_train_openwakeword import augment, streaming_feature_frames, warmed_stream_state


ROOT = Path(__file__).resolve().parents[1]


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def read_local_wav(path: Path) -> np.ndarray:
    with wave.open(str(path), "rb") as handle:
        if handle.getnchannels() != 1 or handle.getframerate() != 16_000 or handle.getsampwidth() != 2:
            raise RuntimeError(f"Formato incompatible: {path}")
        samples = np.frombuffer(handle.readframes(handle.getnframes()), dtype=np.int16).copy()
    if samples.size < 1:
        raise RuntimeError(f"Audio vacio: {path}")
    return np.pad(samples[-32_000:], (max(0, 32_000 - samples.size), 0)).astype(np.int16)


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Extrae hard negatives locales, verifica el artefacto y elimina el audio crudo."
    )
    parser.add_argument(
        "--raw-dir", type=Path, default=ROOT / "tmp" / "hotword_training" / "hard_negative_raw"
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=ROOT / "tmp" / "hotword_training" / "hard_negative_features.npz",
    )
    parser.add_argument(
        "--evidence",
        type=Path,
        default=ROOT / "runtime" / "presence_hotword_hard_negative_training.json",
    )
    parser.add_argument("--augmentations", type=int, default=2)
    parser.add_argument("--top-frames", type=int, default=3)
    parser.add_argument("--seed", type=int, default=20260715)
    parser.add_argument("--append-existing", action="store_true")
    args = parser.parse_args()

    paths = sorted(args.raw_dir.glob("*.wav"))
    if not paths:
        raise RuntimeError(f"No hay WAV temporales en {args.raw_dir}")
    cache = ROOT / "tmp" / "hotword_training" / "cache"
    extractor = AudioFeatures(
        melspec_model_path=str(cache / "melspectrogram.onnx"),
        embedding_model_path=str(cache / "embedding_model.onnx"),
        inference_framework="onnx",
        device="cpu",
        ncpu=4,
    )
    stream_state = warmed_stream_state(extractor)
    model_path = ROOT / "presence" / "models" / "aester.onnx"
    session = ort.InferenceSession(str(model_path), providers=["CPUExecutionProvider"])
    input_name = session.get_inputs()[0].name
    rng = np.random.default_rng(args.seed)
    selected: list[np.ndarray] = []
    groups: list[int] = []
    scores: list[float] = []

    for group, path in enumerate(paths):
        base = read_local_wav(path)
        for version in [base] + [augment(base, rng) for _ in range(args.augmentations)]:
            frames, _ = streaming_feature_frames(extractor, version, stream_state)
            frame_scores = session.run(None, {input_name: frames})[0].reshape(-1)
            top = np.argsort(frame_scores)[-args.top_frames :]
            selected.extend(frames[top])
            groups.extend([group] * len(top))
            scores.extend(float(frame_scores[index]) for index in top)

    features = np.stack(selected).astype(np.float32)
    group_ids = np.asarray(groups, dtype=np.int16)
    selected_scores = np.asarray(scores, dtype=np.float32)
    newly_extracted_count = int(features.shape[0])
    previous_source_count = 0
    if args.append_existing and args.output.is_file():
        with np.load(args.output) as previous:
            previous_features = previous["features"].astype(np.float32)
            previous_groups = previous["group_ids"].astype(np.int16)
            previous_scores = previous["scores_before_training"].astype(np.float32)
        previous_source_count = int(np.unique(previous_groups).size)
        group_ids = group_ids + (int(previous_groups.max()) + 1)
        features = np.concatenate([previous_features, features])
        group_ids = np.concatenate([previous_groups, group_ids])
        selected_scores = np.concatenate([previous_scores, selected_scores])
    args.output.parent.mkdir(parents=True, exist_ok=True)
    partial = args.output.with_suffix(".partial.npz")
    with partial.open("wb") as handle:
        np.savez_compressed(
            handle,
            features=features,
            group_ids=group_ids,
            source_count=np.array([previous_source_count + len(paths)], dtype=np.int16),
            augmentation_count=np.array([args.augmentations], dtype=np.int16),
            top_frames=np.array([args.top_frames], dtype=np.int16),
            scores_before_training=selected_scores,
        )
    partial.replace(args.output)

    with np.load(args.output) as verified:
        if verified["features"].shape != features.shape or not np.isfinite(verified["features"]).all():
            raise RuntimeError("El artefacto de caracteristicas no supero la verificacion")
    artifact_hash = sha256(args.output)

    # La politica acordada es retener solo caracteristicas. El audio crudo se borra
    # unicamente despues de verificar forma, finitud y hash del NPZ persistido.
    for path in paths:
        path.unlink()
    if args.raw_dir.exists() and not any(args.raw_dir.iterdir()):
        args.raw_dir.rmdir()
    remaining = list(args.raw_dir.glob("*.wav")) if args.raw_dir.exists() else []
    if remaining:
        raise RuntimeError(f"Quedaron {len(remaining)} WAV crudos sin borrar")

    evidence = {
        "completed_at_utc": datetime.now(timezone.utc).isoformat(),
        "method": "streaming hard-negative mining; top-scoring frames per false activation",
        "audio_local_only": True,
        "source_wav_count_this_extraction": len(paths),
        "source_count_total": previous_source_count + len(paths),
        "augmentation_variants_per_source": args.augmentations,
        "top_frames_per_version": args.top_frames,
        "feature_shape": list(features.shape),
        "newly_extracted_feature_count": newly_extracted_count,
        "group_count": int(np.unique(group_ids).size),
        "score_before_training_min": float(selected_scores.min()),
        "score_before_training_max": float(selected_scores.max()),
        "feature_artifact_sha256": artifact_hash,
        "raw_audio_deleted_after_feature_verification": True,
        "raw_wav_remaining": 0,
    }
    args.evidence.parent.mkdir(parents=True, exist_ok=True)
    args.evidence.write_text(json.dumps(evidence, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(evidence))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
