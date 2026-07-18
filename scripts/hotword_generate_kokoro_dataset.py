from __future__ import annotations

import argparse
import gc
import hashlib
import json
import random
import wave
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import soundfile as sf
from kokoro import KPipeline
from scipy.signal import resample_poly


ROOT = Path(__file__).resolve().parents[1]
TRAIN_VOICES = {
    "a": ["af_heart", "af_bella", "af_nicole", "af_sarah", "am_adam", "am_michael", "am_echo"],
    "b": ["bf_emma", "bf_isabella", "bm_george", "bm_lewis"],
    "e": ["ef_dora", "em_alex"],
}
TEST_VOICES = {
    "a": ["af_sky", "am_fenrir"],
    "b": ["bf_alice", "bm_daniel"],
    "e": ["em_santa"],
}
POSITIVE_TEXTS = ["Aester", "Aester.", "Aester!", "Aester?"]
NEGATIVE_TEXTS = {
    "a": ["hello", "good morning", "thank you", "computer", "hey Siri", "Alexa", "open the calendar", "what time is it"],
    "b": ["hello", "good evening", "thank you", "computer", "hey Siri", "Alexa", "open the notes", "what is the weather"],
    "e": ["hola", "buenos días", "gracias", "computadora", "abre el calendario", "qué hora es", "hasta luego", "reproduce música"],
}
SPEEDS = [0.72, 0.80, 0.88, 0.96, 1.00, 1.08, 1.16, 1.24, 1.28]


def write_clip(path: Path, audio: np.ndarray) -> None:
    samples = resample_poly(np.asarray(audio, dtype=np.float32), 2, 3)
    target = 32_000
    if samples.shape[0] < target:
        before = (target - samples.shape[0]) // 2
        samples = np.pad(samples, (before, target - samples.shape[0] - before))
    elif samples.shape[0] > target:
        start = (samples.shape[0] - target) // 2
        samples = samples[start : start + target]
    partial = path.with_name(path.stem + ".partial.wav")
    sf.write(partial, samples, 16_000, subtype="PCM_16")
    partial.replace(path)


def valid_clip(path: Path) -> bool:
    try:
        with wave.open(str(path), "rb") as handle:
            return (
                handle.getnchannels() == 1
                and handle.getframerate() == 16_000
                and handle.getsampwidth() == 2
                and handle.getnframes() == 32_000
            )
    except (OSError, EOFError, wave.Error):
        return False


def synthesize(pipeline: KPipeline, text: str, voice: str, speed: float) -> np.ndarray:
    parts = [audio for _, _, audio in pipeline(text, voice=voice, speed=speed)]
    if not parts:
        raise RuntimeError(f"Kokoro no produjo audio para voice={voice!r}, text={text!r}")
    return np.concatenate(parts)


def generate_split(
    base: Path,
    split: str,
    voices_by_language: dict[str, list[str]],
    samples_per_voice: int,
    rng: random.Random,
) -> list[dict]:
    records: list[dict] = []
    for language, voices in voices_by_language.items():
        pipeline = KPipeline(lang_code=language, repo_id="hexgrad/Kokoro-82M")
        for voice in voices:
            for label in ("positive", "negative"):
                output_dir = base / f"{label}_{split}"
                output_dir.mkdir(parents=True, exist_ok=True)
                texts = POSITIVE_TEXTS if label == "positive" else NEGATIVE_TEXTS[language]
                for index in range(samples_per_voice):
                    text = texts[index % len(texts)]
                    speed = SPEEDS[(index + rng.randrange(len(SPEEDS))) % len(SPEEDS)]
                    filename = f"kokoro_{language}_{voice}_{index + 1:04d}.wav"
                    destination = output_dir / filename
                    if not valid_clip(destination):
                        destination.unlink(missing_ok=True)
                        write_clip(destination, synthesize(pipeline, text, voice, speed))
                    records.append(
                        {
                            "split": split,
                            "label": label,
                            "language": language,
                            "voice": voice,
                            "text": text,
                            "speed": speed,
                            "file": str(destination.relative_to(base)),
                        }
                    )
                    if len(records) % 25 == 0:
                        print(json.dumps({"generated": len(records), "last": records[-1]}, ensure_ascii=False))
        del pipeline
        gc.collect()
    return records


def dataset_digest(base: Path, records: list[dict]) -> str:
    digest = hashlib.sha256()
    for record in sorted(records, key=lambda item: item["file"]):
        path = base / record["file"]
        digest.update(record["file"].encode("utf-8"))
        digest.update(path.read_bytes())
    return digest.hexdigest()


def main() -> int:
    parser = argparse.ArgumentParser(description="Genera localmente el corpus Kokoro para Aester.")
    parser.add_argument("--train-samples-per-voice", type=int, default=100)
    parser.add_argument("--test-samples-per-voice", type=int, default=20)
    parser.add_argument("--seed", type=int, default=20260714)
    parser.add_argument("--resume", action="store_true")
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=ROOT / "tmp" / "hotword_training" / "kokoro_dataset",
    )
    args = parser.parse_args()
    if args.output_dir.exists() and any(args.output_dir.rglob("*.wav")) and not args.resume:
        raise RuntimeError(f"Ya hay WAV en {args.output_dir}; no se sobrescribirá un corpus existente")
    rng = random.Random(args.seed)
    records = generate_split(
        args.output_dir,
        "train",
        TRAIN_VOICES,
        max(1, args.train_samples_per_voice),
        rng,
    )
    records.extend(
        generate_split(
            args.output_dir,
            "test",
            TEST_VOICES,
            max(1, args.test_samples_per_voice),
            rng,
        )
    )
    manifest = {
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "generator": "Kokoro-82M local CPU",
        "repo_id": "hexgrad/Kokoro-82M",
        "wake_word": "Aester",
        "sample_rate_hz": 16_000,
        "clip_duration_seconds": 2.0,
        "seed": args.seed,
        "negative_policy": "clearly different words and phrases; no Ester/Aster/Hester-like negatives",
        "audio_local_only": True,
        "train_voices": TRAIN_VOICES,
        "test_voices_unseen_in_train": TEST_VOICES,
        "counts": {
            key: sum(1 for record in records if f"{record['label']}_{record['split']}" == key)
            for key in ("positive_train", "negative_train", "positive_test", "negative_test")
        },
        "dataset_sha256": dataset_digest(args.output_dir, records),
        "records": records,
    }
    manifest_path = args.output_dir / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"manifest": str(manifest_path), **manifest["counts"]}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
