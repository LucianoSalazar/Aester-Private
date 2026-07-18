from __future__ import annotations

import argparse
import hashlib
import json
import math
import random
import wave
from collections import deque
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import onnxruntime as ort
import torch
from openwakeword.utils import AudioFeatures
from torch import nn
from torch.utils.data import DataLoader, TensorDataset


ROOT = Path(__file__).resolve().parents[1]


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def read_pcm16(path: Path) -> np.ndarray:
    with wave.open(str(path), "rb") as handle:
        if handle.getnchannels() != 1 or handle.getframerate() != 16_000 or handle.getsampwidth() != 2:
            raise RuntimeError(f"Formato inválido: {path}")
        samples = np.frombuffer(handle.readframes(handle.getnframes()), dtype=np.int16)
    if samples.shape[0] != 32_000:
        raise RuntimeError(f"Duración inválida: {path} ({samples.shape[0]} muestras)")
    return samples


def augment(samples: np.ndarray, rng: np.random.Generator) -> np.ndarray:
    x = samples.astype(np.float32) / 32768.0
    shift = int(rng.integers(-4_800, 4_801))
    if shift > 0:
        x = np.pad(x, (shift, 0))[: x.shape[0]]
    elif shift < 0:
        x = np.pad(x[-shift:], (0, -shift))
    delay = int(rng.integers(640, 2_881))
    echo = float(rng.uniform(0.08, 0.32))
    reverberated = x.copy()
    reverberated[delay:] += x[:-delay] * echo
    x = reverberated * float(rng.uniform(0.55, 1.15))

    t = np.arange(x.shape[0], dtype=np.float32) / 16_000.0
    noise_kind = int(rng.integers(0, 3))
    if noise_kind == 0:
        noise = rng.normal(0, 1, x.shape[0]).astype(np.float32)
    elif noise_kind == 1:
        noise = rng.normal(0, 1, x.shape[0]).astype(np.float32)
        noise = np.convolve(noise, np.ones(9, dtype=np.float32) / 9, mode="same")
    else:
        noise = np.sin(2 * math.pi * 50 * t) + 0.35 * np.sin(2 * math.pi * 100 * t)
    signal_rms = float(np.sqrt(np.mean(x * x)) + 1e-8)
    noise_rms = float(np.sqrt(np.mean(noise * noise)) + 1e-8)
    snr_db = float(rng.uniform(5.0, 20.0))
    x += noise * (signal_rms / (10 ** (snr_db / 20)) / noise_rms)
    return np.clip(x * 32768.0, -32768, 32767).astype(np.int16)


def extract_paths(
    extractor: AudioFeatures,
    paths: list[Path],
    augmentation_count: int,
    rng: np.random.Generator,
) -> np.ndarray:
    features: list[np.ndarray] = []
    batch: list[np.ndarray] = []
    for index, path in enumerate(paths, 1):
        base = read_pcm16(path)
        batch.append(base)
        for _ in range(augmentation_count):
            batch.append(augment(base, rng))
        if len(batch) >= 64 or index == len(paths):
            embedded = extractor.embed_clips(np.stack(batch), batch_size=16, ncpu=4)
            features.append(embedded.astype(np.float32))
            batch.clear()
            print(json.dumps({"feature_files": index, "total": len(paths)}, ensure_ascii=False))
    return np.concatenate(features, axis=0)


def extract_or_load_cache(
    extractor: AudioFeatures,
    paths: list[Path],
    augmentation_count: int,
    seed: int,
    dataset_sha256: str,
    cache_path: Path,
) -> np.ndarray:
    expected_count = len(paths) * (augmentation_count + 1)
    if cache_path.is_file():
        with np.load(cache_path) as cached:
            cached_features = cached["features"].astype(np.float32)
            cached_dataset = str(cached["dataset_sha256"][0])
            cached_augmentations = int(cached["augmentation_count"][0])
        if (
            cached_dataset == dataset_sha256
            and cached_augmentations == augmentation_count
            and cached_features.shape[0] == expected_count
            and cached_features.shape[1:] == (16, 96)
            and np.isfinite(cached_features).all()
        ):
            print(json.dumps({"feature_cache": str(cache_path), "loaded": expected_count}))
            return cached_features
    features = extract_paths(
        extractor,
        paths,
        augmentation_count,
        np.random.default_rng(seed),
    )
    cache_path.parent.mkdir(parents=True, exist_ok=True)
    partial = cache_path.with_suffix(".partial.npz")
    with partial.open("wb") as handle:
        np.savez_compressed(
            handle,
            features=features,
            dataset_sha256=np.array([dataset_sha256]),
            augmentation_count=np.array([augmentation_count], dtype=np.int16),
        )
    partial.replace(cache_path)
    return features


def warmed_stream_state(extractor: AudioFeatures) -> dict:
    extractor.reset()
    for _ in range(20):
        extractor(np.zeros(1280, dtype=np.int16))
    return {
        "raw_data_buffer": list(extractor.raw_data_buffer),
        "raw_data_maxlen": extractor.raw_data_buffer.maxlen,
        "melspectrogram_buffer": extractor.melspectrogram_buffer.copy(),
        "accumulated_samples": extractor.accumulated_samples,
        "raw_data_remainder": extractor.raw_data_remainder.copy(),
        "feature_buffer": extractor.feature_buffer.copy(),
    }


def restore_stream_state(extractor: AudioFeatures, state: dict) -> None:
    extractor.raw_data_buffer = deque(state["raw_data_buffer"], maxlen=state["raw_data_maxlen"])
    extractor.melspectrogram_buffer = state["melspectrogram_buffer"].copy()
    extractor.accumulated_samples = int(state["accumulated_samples"])
    extractor.raw_data_remainder = state["raw_data_remainder"].copy()
    extractor.feature_buffer = state["feature_buffer"].copy()


def streaming_feature_frames(
    extractor: AudioFeatures,
    samples: np.ndarray,
    state: dict,
) -> tuple[np.ndarray, np.ndarray]:
    restore_stream_state(extractor, state)
    features: list[np.ndarray] = []
    frame_ends: list[int] = []
    for start in range(0, samples.shape[0], 1280):
        frame = samples[start : start + 1280]
        if frame.shape[0] < 1280:
            frame = np.pad(frame, (0, 1280 - frame.shape[0]))
        extractor(frame.astype(np.int16))
        features.append(extractor.get_features(16)[0].astype(np.float32))
        frame_ends.append(min(start + 1280, samples.shape[0]))
    return np.stack(features), np.array(frame_ends, dtype=np.int32)


def active_bounds(samples: np.ndarray) -> tuple[int, int]:
    absolute = np.abs(samples.astype(np.int32))
    threshold = max(180, int(np.percentile(absolute, 99) * 0.06))
    active = np.flatnonzero(absolute >= threshold)
    if active.size == 0:
        return samples.shape[0] // 3, samples.shape[0] * 2 // 3
    return int(active[0]), int(active[-1] + 1)


def nearest_frame_indices(frame_ends: np.ndarray, targets: list[int]) -> list[int]:
    return [int(np.abs(frame_ends - target).argmin()) for target in targets]


def stream_extract_paths(
    extractor: AudioFeatures,
    paths: list[Path],
    label: str,
    augmentation_count: int,
    seed: int,
    dataset_sha256: str,
    cache_path: Path,
    stream_state: dict,
) -> np.ndarray:
    windows_per_version = 2 if label == "positive" else 3
    expected_count = len(paths) * (augmentation_count + 1) * windows_per_version
    if cache_path.is_file():
        with np.load(cache_path) as cached:
            features = cached["features"].astype(np.float32)
            cached_dataset = str(cached["dataset_sha256"][0])
        if cached_dataset == dataset_sha256 and features.shape == (expected_count, 16, 96):
            print(json.dumps({"stream_feature_cache": str(cache_path), "loaded": expected_count}))
            return features
    rng = np.random.default_rng(seed)
    selected: list[np.ndarray] = []
    for index, path in enumerate(paths, 1):
        base = read_pcm16(path)
        versions = [base] + [augment(base, rng) for _ in range(augmentation_count)]
        for samples in versions:
            frames, frame_ends = streaming_feature_frames(extractor, samples, stream_state)
            start, end = active_bounds(samples)
            if label == "positive":
                targets = [end, min(samples.shape[0], end + 1280)]
            else:
                duration = max(1280, end - start)
                targets = [
                    start + int(duration * 0.25),
                    start + int(duration * 0.55),
                    start + int(duration * 0.90),
                ]
            selected.extend(frames[nearest_frame_indices(frame_ends, targets)])
        if index % 50 == 0 or index == len(paths):
            print(json.dumps({"stream_feature_files": index, "total": len(paths), "label": label}))
    features = np.stack(selected).astype(np.float32)
    cache_path.parent.mkdir(parents=True, exist_ok=True)
    partial = cache_path.with_suffix(".partial.npz")
    with partial.open("wb") as handle:
        np.savez_compressed(
            handle,
            features=features,
            dataset_sha256=np.array([dataset_sha256]),
            augmentation_count=np.array([augmentation_count], dtype=np.int16),
            label=np.array([label]),
        )
    partial.replace(cache_path)
    return features


def background_negative_features(
    extractor: AudioFeatures,
    count: int,
    seed: int,
    dataset_sha256: str,
    cache_path: Path,
) -> np.ndarray:
    if cache_path.is_file():
        with np.load(cache_path) as cached:
            features = cached["features"].astype(np.float32)
            cached_dataset = str(cached["dataset_sha256"][0])
        if (
            cached_dataset == dataset_sha256
            and features.shape == (count, 16, 96)
            and np.isfinite(features).all()
        ):
            print(json.dumps({"background_cache": str(cache_path), "loaded": count}))
            return features
    rng = np.random.default_rng(seed)
    clips = np.zeros((count, 32_000), dtype=np.int16)
    timeline = np.arange(32_000, dtype=np.float32) / 16_000.0
    for index in range(count):
        kind = index % 4
        if kind == 0:
            samples = np.zeros(32_000, dtype=np.float32)
        elif kind == 1:
            samples = rng.normal(0, rng.uniform(15, 500), 32_000).astype(np.float32)
        elif kind == 2:
            amplitude = float(rng.uniform(20, 500))
            samples = amplitude * np.sin(2 * math.pi * float(rng.choice([50, 60, 100, 120])) * timeline)
            samples += rng.normal(0, amplitude * 0.15, 32_000)
        else:
            samples = rng.normal(0, rng.uniform(10, 180), 32_000).astype(np.float32)
            for _ in range(int(rng.integers(1, 5))):
                start = int(rng.integers(0, 31_600))
                samples[start : start + 400] += np.hanning(400) * float(rng.uniform(100, 900))
        clips[index] = np.clip(samples, -32768, 32767).astype(np.int16)
    features = extractor.embed_clips(clips, batch_size=32, ncpu=4).astype(np.float32)
    cache_path.parent.mkdir(parents=True, exist_ok=True)
    partial = cache_path.with_suffix(".partial.npz")
    with partial.open("wb") as handle:
        np.savez_compressed(
            handle,
            features=features,
            dataset_sha256=np.array([dataset_sha256]),
            seed=np.array([seed], dtype=np.int64),
        )
    partial.replace(cache_path)
    return features


def background_stream_negative_features(
    extractor: AudioFeatures,
    count: int,
    seed: int,
    dataset_sha256: str,
    cache_path: Path,
    stream_state: dict,
) -> np.ndarray:
    if cache_path.is_file():
        with np.load(cache_path) as cached:
            features = cached["features"].astype(np.float32)
            cached_dataset = str(cached["dataset_sha256"][0])
        if cached_dataset == dataset_sha256 and features.shape == (count, 16, 96):
            print(json.dumps({"background_stream_cache": str(cache_path), "loaded": count}))
            return features
    rng = np.random.default_rng(seed)
    timeline = np.arange(32_000, dtype=np.float32) / 16_000.0
    selected: list[np.ndarray] = []
    for index in range(count):
        kind = index % 4
        if kind == 0:
            samples = np.zeros(32_000, dtype=np.float32)
        elif kind == 1:
            samples = rng.normal(0, rng.uniform(15, 500), 32_000).astype(np.float32)
        elif kind == 2:
            amplitude = float(rng.uniform(20, 500))
            samples = amplitude * np.sin(2 * math.pi * float(rng.choice([50, 60, 100, 120])) * timeline)
            samples += rng.normal(0, amplitude * 0.15, 32_000)
        else:
            samples = rng.normal(0, rng.uniform(10, 180), 32_000).astype(np.float32)
            for _ in range(int(rng.integers(1, 5))):
                start = int(rng.integers(0, 31_600))
                samples[start : start + 400] += np.hanning(400) * float(rng.uniform(100, 900))
        frames, _ = streaming_feature_frames(
            extractor,
            np.clip(samples, -32768, 32767).astype(np.int16),
            stream_state,
        )
        selected.append(frames[-1])
    features = np.stack(selected).astype(np.float32)
    cache_path.parent.mkdir(parents=True, exist_ok=True)
    partial = cache_path.with_suffix(".partial.npz")
    with partial.open("wb") as handle:
        np.savez_compressed(
            handle,
            features=features,
            dataset_sha256=np.array([dataset_sha256]),
            seed=np.array([seed], dtype=np.int64),
        )
    partial.replace(cache_path)
    return features


class WakeWordNet(nn.Module):
    def __init__(self, input_shape: tuple[int, int]) -> None:
        super().__init__()
        flattened = input_shape[0] * input_shape[1]
        self.network = nn.Sequential(
            nn.Flatten(),
            nn.Linear(flattened, 128),
            nn.LayerNorm(128),
            nn.ReLU(),
            nn.Linear(128, 128),
            nn.LayerNorm(128),
            nn.ReLU(),
            nn.Linear(128, 1),
        )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return self.network(x)


class ExportModel(nn.Module):
    def __init__(self, model: WakeWordNet) -> None:
        super().__init__()
        self.model = model

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return torch.sigmoid(self.model(x))


def predict(model: WakeWordNet, x: np.ndarray) -> np.ndarray:
    model.eval()
    results: list[np.ndarray] = []
    with torch.no_grad():
        for start in range(0, x.shape[0], 256):
            logits = model(torch.from_numpy(x[start : start + 256]))
            results.append(torch.sigmoid(logits).cpu().numpy().reshape(-1))
    return np.concatenate(results)


def choose_threshold(positive_scores: np.ndarray, negative_scores: np.ndarray) -> dict:
    candidates: list[dict] = []
    for threshold in np.arange(0.05, 0.951, 0.01):
        recall = float((positive_scores >= threshold).mean())
        false_positive_rate = float((negative_scores >= threshold).mean())
        candidates.append(
            {
                "threshold": round(float(threshold), 2),
                "recall": round(recall, 6),
                "false_positive_rate": round(false_positive_rate, 6),
                "score": recall - 3.0 * false_positive_rate,
            }
        )
    constrained = [item for item in candidates if item["false_positive_rate"] <= 0.01]
    pool = constrained or candidates
    best = max(pool, key=lambda item: (item["recall"], item["score"], item["threshold"]))
    return {key: value for key, value in best.items() if key != "score"}


def train_model(
    x_train: np.ndarray,
    y_train: np.ndarray,
    x_val: np.ndarray,
    y_val: np.ndarray,
    epochs: int,
    seed: int,
) -> tuple[WakeWordNet, list[dict]]:
    torch.manual_seed(seed)
    model = WakeWordNet(tuple(x_train.shape[1:]))
    optimizer = torch.optim.AdamW(model.parameters(), lr=1e-3, weight_decay=1e-4)
    loss_fn = nn.BCEWithLogitsLoss()
    generator = torch.Generator().manual_seed(seed)
    loader = DataLoader(
        TensorDataset(torch.from_numpy(x_train), torch.from_numpy(y_train[:, None])),
        batch_size=128,
        shuffle=True,
        generator=generator,
    )
    history: list[dict] = []
    best_state: dict | None = None
    best_val = float("inf")
    stale = 0
    for epoch in range(1, epochs + 1):
        model.train()
        losses: list[float] = []
        for features, labels in loader:
            optimizer.zero_grad(set_to_none=True)
            loss = loss_fn(model(features), labels)
            loss.backward()
            optimizer.step()
            losses.append(float(loss.detach()))
        model.eval()
        with torch.no_grad():
            val_loss = float(
                loss_fn(model(torch.from_numpy(x_val)), torch.from_numpy(y_val[:, None])).detach()
            )
        record = {
            "epoch": epoch,
            "train_loss": round(float(np.mean(losses)), 6),
            "validation_loss": round(val_loss, 6),
        }
        history.append(record)
        print(json.dumps(record))
        if val_loss < best_val - 1e-5:
            best_val = val_loss
            best_state = {name: value.detach().clone() for name, value in model.state_dict().items()}
            stale = 0
        else:
            stale += 1
            if stale >= 8:
                break
    if best_state is None:
        raise RuntimeError("No se obtuvo un checkpoint válido")
    model.load_state_dict(best_state)
    return model, history


def main() -> int:
    parser = argparse.ArgumentParser(description="Entrena un clasificador openWakeWord local para Aester.")
    parser.add_argument("--training-dir", type=Path, default=ROOT / "tmp" / "hotword_training")
    parser.add_argument("--augmentations", type=int, default=2)
    parser.add_argument("--epochs", type=int, default=60)
    parser.add_argument("--seed", type=int, default=20260714)
    parser.add_argument("--deployment-threshold", type=float)
    parser.add_argument("--hard-negative-weight", type=int, default=10)
    parser.add_argument("--real-voice-weight", type=int)
    parser.add_argument("--output", type=Path, default=ROOT / "tmp" / "hotword_training" / "aester.onnx")
    args = parser.parse_args()
    random.seed(args.seed)
    np.random.seed(args.seed)
    rng = np.random.default_rng(args.seed)
    dataset = args.training_dir / "kokoro_dataset"
    dataset_manifest = json.loads((dataset / "manifest.json").read_text(encoding="utf-8"))
    dataset_sha256 = str(dataset_manifest["dataset_sha256"])
    paths = {
        name: sorted((dataset / name).glob("*.wav"))
        for name in ("positive_train", "negative_train", "positive_test", "negative_test")
    }
    if any(not value for value in paths.values()):
        raise RuntimeError(f"Corpus Kokoro incompleto: { {key: len(value) for key, value in paths.items()} }")
    cache = args.training_dir / "cache"
    extractor = AudioFeatures(
        melspec_model_path=str(cache / "melspectrogram.onnx"),
        embedding_model_path=str(cache / "embedding_model.onnx"),
        inference_framework="onnx",
        device="cpu",
        ncpu=4,
    )
    stream_state = warmed_stream_state(extractor)
    feature_cache = args.training_dir / "feature_cache"
    positive_train = stream_extract_paths(
        extractor,
        paths["positive_train"],
        "positive",
        args.augmentations,
        args.seed + 11,
        dataset_sha256,
        feature_cache / f"stream_positive_train_aug{args.augmentations}.npz",
        stream_state,
    )
    negative_train = stream_extract_paths(
        extractor,
        paths["negative_train"],
        "negative",
        args.augmentations,
        args.seed + 22,
        dataset_sha256,
        feature_cache / f"stream_negative_train_aug{args.augmentations}.npz",
        stream_state,
    )
    positive_test = stream_extract_paths(
        extractor,
        paths["positive_test"],
        "positive",
        1,
        args.seed + 33,
        dataset_sha256,
        feature_cache / "stream_positive_test_aug1.npz",
        stream_state,
    )
    negative_test = stream_extract_paths(
        extractor,
        paths["negative_test"],
        "negative",
        1,
        args.seed + 44,
        dataset_sha256,
        feature_cache / "stream_negative_test_aug1.npz",
        stream_state,
    )
    background_train = background_stream_negative_features(
        extractor,
        1300,
        args.seed + 55,
        dataset_sha256,
        feature_cache / "stream_background_train_1300.npz",
        stream_state,
    )
    background_test = background_stream_negative_features(
        extractor,
        200,
        args.seed + 66,
        dataset_sha256,
        feature_cache / "stream_background_test_200.npz",
        stream_state,
    )
    with np.load(args.training_dir / "real_voice_features.npz") as real_file:
        real_features = real_file["embeddings"].astype(np.float32)
        source_real_weight = int(real_file["weight"][0])
    real_weight = max(1, args.real_voice_weight or source_real_weight)
    if real_features.shape[1:] != positive_train.shape[1:]:
        raise RuntimeError(
            f"Features reales incompatibles: {real_features.shape[1:]} != {positive_train.shape[1:]}"
        )
    # Reserva un 25% de voz real para calibrar sin fuga de train/evaluación.
    # Las restantes sí se ponderan 3x, siguiendo el enfoque CoreWorxLab.
    real_order = rng.permutation(real_features.shape[0])
    real_validation_count = max(8, int(round(real_features.shape[0] * 0.25)))
    real_validation = real_features[real_order[:real_validation_count]]
    real_train = real_features[real_order[real_validation_count:]]

    hard_negative_path = args.training_dir / "hard_negative_features.npz"
    hard_negative_train_base = np.empty((0, 16, 96), dtype=np.float32)
    hard_negative_validation = np.empty((0, 16, 96), dtype=np.float32)
    hard_negative_source_count = 0
    if hard_negative_path.is_file():
        with np.load(hard_negative_path) as hard_file:
            hard_features = hard_file["features"].astype(np.float32)
            hard_groups = hard_file["group_ids"].astype(np.int32)
        if hard_features.shape[1:] != (16, 96) or hard_groups.shape != (hard_features.shape[0],):
            raise RuntimeError("Artefacto de hard negatives incompatible")
        unique_groups = np.unique(hard_groups)
        hard_negative_source_count = int(unique_groups.size)
        hard_order = np.random.default_rng(args.seed + 77).permutation(unique_groups)
        validation_groups = max(1, int(round(unique_groups.size * 0.20)))
        hard_validation_groups = hard_order[:validation_groups]
        hard_train_groups = hard_order[validation_groups:]
        hard_negative_train_base = hard_features[np.isin(hard_groups, hard_train_groups)]
        hard_negative_validation = hard_features[np.isin(hard_groups, hard_validation_groups)]
        if hard_negative_train_base.size == 0 or hard_negative_validation.size == 0:
            raise RuntimeError("No fue posible separar hard negatives por fuente")

    positive_train = np.concatenate([positive_train, np.repeat(real_train, real_weight, axis=0)])
    negative_train = np.concatenate(
        [
            negative_train,
            background_train,
            np.repeat(hard_negative_train_base, max(1, args.hard_negative_weight), axis=0),
        ]
    )
    x_train = np.concatenate([positive_train, negative_train]).astype(np.float32)
    y_train = np.concatenate(
        [np.ones(positive_train.shape[0], dtype=np.float32), np.zeros(negative_train.shape[0], dtype=np.float32)]
    )
    permutation = rng.permutation(x_train.shape[0])
    x_train, y_train = x_train[permutation], y_train[permutation]
    x_val = np.concatenate(
        [positive_test, negative_test, background_test, hard_negative_validation]
    ).astype(np.float32)
    y_val = np.concatenate(
        [
            np.ones(positive_test.shape[0], dtype=np.float32),
            np.zeros(
                negative_test.shape[0] + background_test.shape[0] + hard_negative_validation.shape[0],
                dtype=np.float32,
            ),
        ]
    )
    model, history = train_model(x_train, y_train, x_val, y_val, max(1, args.epochs), args.seed)
    positive_scores_synthetic = predict(model, positive_test)
    positive_scores_real_holdout = predict(model, real_validation)
    positive_scores = np.concatenate([positive_scores_synthetic, positive_scores_real_holdout])
    negative_scores_synthetic = predict(model, negative_test)
    negative_scores_background = predict(model, background_test)
    negative_scores_hard = (
        predict(model, hard_negative_validation)
        if hard_negative_validation.shape[0]
        else np.empty(0, dtype=np.float32)
    )
    negative_scores = np.concatenate(
        [negative_scores_synthetic, negative_scores_background, negative_scores_hard]
    )
    automatic_threshold = choose_threshold(positive_scores, negative_scores)
    if args.deployment_threshold is None:
        threshold = automatic_threshold
        threshold_source = "automatic_window_validation"
    else:
        configured_threshold = float(args.deployment_threshold)
        if not 0.0 < configured_threshold < 1.0:
            raise RuntimeError("--deployment-threshold debe estar entre 0 y 1")
        threshold = {
            "threshold": round(configured_threshold, 4),
            "recall": round(float((positive_scores >= configured_threshold).mean()), 6),
            "false_positive_rate": round(float((negative_scores >= configured_threshold).mean()), 6),
        }
        threshold_source = "explicit_streaming_calibration"

    args.output.parent.mkdir(parents=True, exist_ok=True)
    export = ExportModel(model).eval()
    dummy = torch.zeros((1,) + tuple(x_train.shape[1:]), dtype=torch.float32)
    torch.onnx.export(
        export,
        dummy,
        str(args.output),
        input_names=["features"],
        output_names=["aester_score"],
        dynamic_axes={"features": {0: "batch"}, "aester_score": {0: "batch"}},
        opset_version=17,
        dynamo=False,
    )
    session = ort.InferenceSession(str(args.output), providers=["CPUExecutionProvider"])
    onnx_scores = session.run(None, {session.get_inputs()[0].name: positive_test[:2]})[0].reshape(-1)
    torch_scores = positive_scores_synthetic[:2]
    if not np.allclose(onnx_scores, torch_scores, atol=1e-5):
        raise RuntimeError("La salida ONNX no coincide con PyTorch")
    metadata = {
        "trained_at_utc": datetime.now(timezone.utc).isoformat(),
        "method": (
            "Kokoro multi-voice/speed + clear negatives + streaming-aligned 80 ms windows + "
            "local real voice features weighted 3x + locally mined hard negatives"
        ),
        "feature_backbone": (
            "openWakeWord melspectrogram.onnx + embedding_model.onnx; 16x96 windows from "
            "the same streaming AudioFeatures buffer used at inference"
        ),
        "synthetic_dataset_sha256": dataset_sha256,
        "audio_local_only": True,
        "seed": args.seed,
        "augmentation_variants_per_synthetic_train_clip": args.augmentations,
        "counts": {
            "positive_train_features": int(positive_train.shape[0]),
            "negative_train_features": int(negative_train.shape[0]),
            "positive_test_features": int(positive_test.shape[0]),
            "negative_test_features": int(negative_test.shape[0]),
            "background_train_features": int(background_train.shape[0]),
            "background_test_features": int(background_test.shape[0]),
            "real_voice_original_features": int(real_features.shape[0]),
            "real_voice_train_original_features": int(real_train.shape[0]),
            "real_voice_validation_holdout_features": int(real_validation.shape[0]),
            "real_voice_weight": real_weight,
            "real_voice_source_recommended_weight": source_real_weight,
            "hard_negative_source_count": hard_negative_source_count,
            "hard_negative_train_base_features": int(hard_negative_train_base.shape[0]),
            "hard_negative_train_weight": max(1, args.hard_negative_weight),
            "hard_negative_validation_features": int(hard_negative_validation.shape[0]),
        },
        "input_shape": list(x_train.shape[1:]),
        "validation": {
            **threshold,
            "confirmation_frames": 2,
            "threshold_source": threshold_source,
            "automatic_window_threshold": automatic_threshold,
            "synthetic_positive_recall": round(
                float((positive_scores_synthetic >= threshold["threshold"]).mean()), 6
            ),
            "real_holdout_recall": round(
                float((positive_scores_real_holdout >= threshold["threshold"]).mean()), 6
            ),
            "negative_false_positive_rate": round(
                float((negative_scores >= threshold["threshold"]).mean()), 6
            ),
            "synthetic_negative_false_positive_rate": round(
                float((negative_scores_synthetic >= threshold["threshold"]).mean()), 6
            ),
            "background_false_positive_rate": round(
                float((negative_scores_background >= threshold["threshold"]).mean()), 6
            ),
            "hard_negative_false_positive_rate": (
                round(float((negative_scores_hard >= threshold["threshold"]).mean()), 6)
                if negative_scores_hard.size
                else None
            ),
        },
        "history": history,
        "onnx_sha256": sha256(args.output),
        "onnx_verified_against_pytorch": True,
    }
    metadata_path = args.output.with_suffix(".training.json")
    metadata_path.write_text(json.dumps(metadata, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"model": str(args.output), "metadata": str(metadata_path), **threshold}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
