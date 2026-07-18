from __future__ import annotations

import argparse
import hashlib
import json
import wave
from datetime import datetime, timezone
from pathlib import Path

import numpy as np


ROOT = Path(__file__).resolve().parents[1]
EXPECTED_SPLITS = ("positive_train", "negative_train", "positive_test", "negative_test")


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def inspect_wav(path: Path) -> dict:
    with wave.open(str(path), "rb") as handle:
        channels = handle.getnchannels()
        sample_rate = handle.getframerate()
        sample_width = handle.getsampwidth()
        frame_count = handle.getnframes()
        pcm = handle.readframes(frame_count)
    if (channels, sample_rate, sample_width, frame_count) != (1, 16_000, 2, 32_000):
        raise RuntimeError(
            f"Formato inválido en {path}: channels={channels}, rate={sample_rate}, "
            f"width={sample_width}, frames={frame_count}"
        )
    samples = np.frombuffer(pcm, dtype=np.int16).astype(np.float32)
    rms = float(np.sqrt(np.mean(samples * samples)))
    peak = int(np.max(np.abs(samples)))
    if not np.isfinite(rms) or rms < 50.0 or peak < 200:
        raise RuntimeError(f"Audio silencioso o inválido en {path}: rms={rms:.3f}, peak={peak}")
    return {"rms": rms, "peak": peak}


def main() -> int:
    parser = argparse.ArgumentParser(description="Valida el corpus local de entrenamiento Aester.")
    parser.add_argument(
        "--training-dir",
        type=Path,
        default=ROOT / "tmp" / "hotword_training",
    )
    parser.add_argument(
        "--evidence",
        type=Path,
        default=ROOT / "runtime" / "presence_hotword_training_data.json",
    )
    args = parser.parse_args()
    dataset = args.training_dir / "kokoro_dataset"
    manifest_path = dataset / "manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))

    split_evidence: dict[str, dict] = {}
    all_paths: list[Path] = []
    for split in EXPECTED_SPLITS:
        paths = sorted((dataset / split).glob("*.wav"))
        expected = int(manifest["counts"][split])
        if len(paths) != expected:
            raise RuntimeError(f"Conteo inválido para {split}: {len(paths)} != {expected}")
        metrics = [inspect_wav(path) for path in paths]
        rms = np.array([item["rms"] for item in metrics], dtype=np.float64)
        peak = np.array([item["peak"] for item in metrics], dtype=np.int32)
        split_evidence[split] = {
            "count": len(paths),
            "rms_min": round(float(rms.min()), 3),
            "rms_median": round(float(np.median(rms)), 3),
            "rms_max": round(float(rms.max()), 3),
            "peak_min": int(peak.min()),
            "peak_max": int(peak.max()),
        }
        all_paths.extend(paths)

    train_voices = {
        voice for voices in manifest["train_voices"].values() for voice in voices
    }
    test_voices = {
        voice for voices in manifest["test_voices_unseen_in_train"].values() for voice in voices
    }
    overlap = sorted(train_voices & test_voices)
    if overlap:
        raise RuntimeError(f"Voces filtradas entre train/test: {overlap}")

    real_manifest = json.loads(
        (args.training_dir / "raw_real_manifest.json").read_text(encoding="utf-8")
    )
    extraction = real_manifest.get("feature_extraction") or {}
    feature_path = args.training_dir / str(extraction.get("feature_file") or "")
    if not extraction.get("verified") or extraction.get("raw_wav_deleted") != real_manifest.get("sample_count"):
        raise RuntimeError("Las características reales no están verificadas o los WAV crudos no se borraron")
    if not feature_path.is_file() or sha256(feature_path) != extraction.get("feature_sha256"):
        raise RuntimeError("El hash de las características reales no coincide")
    raw_remaining = list((args.training_dir / "raw_real").glob("*.wav"))
    if raw_remaining:
        raise RuntimeError(f"Aún quedan {len(raw_remaining)} WAV reales crudos")

    evidence = {
        "validated_at_utc": datetime.now(timezone.utc).isoformat(),
        "audio_local_only": True,
        "synthetic_generator": manifest["generator"],
        "synthetic_dataset_sha256": manifest["dataset_sha256"],
        "synthetic_total": len(all_paths),
        "splits": split_evidence,
        "train_voice_count": len(train_voices),
        "test_voice_count": len(test_voices),
        "train_test_voice_overlap": overlap,
        "negative_policy": manifest["negative_policy"],
        "real_voice": {
            "authorized_samples": int(real_manifest["sample_count"]),
            "feature_shape": extraction["feature_shape"],
            "feature_sha256": extraction["feature_sha256"],
            "weight": int(extraction["real_voice_weight"]),
            "feature_extraction_verified": True,
            "raw_wav_deleted": int(extraction["raw_wav_deleted"]),
            "raw_wav_remaining": 0,
        },
    }
    args.evidence.parent.mkdir(parents=True, exist_ok=True)
    args.evidence.write_text(json.dumps(evidence, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(evidence, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
