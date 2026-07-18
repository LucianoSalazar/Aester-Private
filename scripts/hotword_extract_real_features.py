from __future__ import annotations

import argparse
import hashlib
import json
import urllib.request
import wave
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
from openwakeword.utils import AudioFeatures


ROOT = Path(__file__).resolve().parents[1]
MODEL_URLS = {
    "melspectrogram.onnx": "https://github.com/dscripka/openWakeWord/releases/download/v0.5.1/melspectrogram.onnx",
    "embedding_model.onnx": "https://github.com/dscripka/openWakeWord/releases/download/v0.5.1/embedding_model.onnx",
}


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def ensure_feature_models(cache_dir: Path) -> dict[str, Path]:
    cache_dir.mkdir(parents=True, exist_ok=True)
    resolved: dict[str, Path] = {}
    for name, url in MODEL_URLS.items():
        destination = cache_dir / name
        if not destination.is_file() or destination.stat().st_size == 0:
            partial = destination.with_suffix(destination.suffix + ".partial")
            urllib.request.urlretrieve(url, partial)
            partial.replace(destination)
        resolved[name] = destination
    return resolved


def read_wav(path: Path) -> np.ndarray:
    with wave.open(str(path), "rb") as handle:
        if handle.getnchannels() != 1 or handle.getframerate() != 16_000 or handle.getsampwidth() != 2:
            raise RuntimeError(f"Formato inesperado en {path.name}; se requiere PCM16 mono a 16 kHz")
        pcm = handle.readframes(handle.getnframes())
    samples = np.frombuffer(pcm, dtype=np.int16)
    expected = 32_000
    if samples.shape[0] < expected:
        samples = np.pad(samples, (0, expected - samples.shape[0]))
    return samples[:expected]


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Extrae embeddings openWakeWord locales y elimina los WAV reales verificados."
    )
    parser.add_argument(
        "--training-dir",
        type=Path,
        default=ROOT / "tmp" / "hotword_training",
    )
    parser.add_argument("--keep-raw", action="store_true")
    args = parser.parse_args()
    raw_dir = args.training_dir / "raw_real"
    manifest_path = args.training_dir / "raw_real_manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    wav_paths = sorted(raw_dir.glob("aester_real_*.wav"))
    expected_count = int(manifest.get("sample_count") or 0)
    if expected_count < 20 or len(wav_paths) != expected_count:
        raise RuntimeError(f"Corpus incompleto: manifiesto={expected_count}, WAV={len(wav_paths)}")

    models = ensure_feature_models(args.training_dir / "cache")
    extractor = AudioFeatures(
        melspec_model_path=str(models["melspectrogram.onnx"]),
        embedding_model_path=str(models["embedding_model.onnx"]),
        inference_framework="onnx",
        device="cpu",
        ncpu=4,
    )
    clips = np.stack([read_wav(path) for path in wav_paths])
    embeddings = extractor.embed_clips(clips, batch_size=16, ncpu=4).astype(np.float32)
    if embeddings.shape[0] != expected_count or embeddings.ndim != 3 or not np.isfinite(embeddings).all():
        raise RuntimeError(f"Extracción inválida: shape={embeddings.shape}")

    feature_path = args.training_dir / "real_voice_features.npz"
    partial = feature_path.with_suffix(".partial.npz")
    with partial.open("wb") as handle:
        np.savez_compressed(
            handle,
            embeddings=embeddings,
            sample_ids=np.array([path.stem for path in wav_paths]),
            weight=np.array([3], dtype=np.int16),
        )
    with np.load(partial) as verified:
        verified_embeddings = verified["embeddings"]
        if verified_embeddings.shape != embeddings.shape or not np.array_equal(verified_embeddings, embeddings):
            raise RuntimeError("La verificación de características persistidas falló")
    partial.replace(feature_path)

    deleted = 0
    if not args.keep_raw:
        for path in wav_paths:
            path.unlink()
            deleted += 1
        try:
            raw_dir.rmdir()
        except OSError:
            pass

    manifest["feature_extraction"] = {
        "completed_at_utc": datetime.now(timezone.utc).isoformat(),
        "framework": "openwakeword-onnx-feature-backbone",
        "feature_file": feature_path.name,
        "feature_sha256": sha256(feature_path),
        "feature_shape": list(embeddings.shape),
        "real_voice_weight": 3,
        "verified": True,
        "raw_wav_deleted": deleted,
        "raw_wav_retained": bool(args.keep_raw),
        "feature_model_sources": MODEL_URLS,
    }
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(
        json.dumps(
            {
                "features": str(feature_path),
                "shape": list(embeddings.shape),
                "sha256": manifest["feature_extraction"]["feature_sha256"],
                "raw_wav_deleted": deleted,
            },
            ensure_ascii=False,
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
