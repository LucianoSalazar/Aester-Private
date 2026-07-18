from __future__ import annotations

import argparse
import hashlib
import json
import math
import os
import time
import wave
from array import array
from datetime import datetime, timezone
from pathlib import Path

import pyaudio


ROOT = Path(__file__).resolve().parents[1]
RATE = 16_000
CHANNELS = 1
CHUNK = 1_024
FORMAT = pyaudio.paInt16
DURATION_SECONDS = 2.0

CONDITIONS = [
    "natural, distancia habitual",
    "natural, un poco más cerca",
    "natural, mirando levemente al costado",
    "natural, tono algo más grave",
    "natural, tono algo más agudo",
    "más rápido de lo habitual",
    "más lento de lo habitual",
    "voz suave, sin susurrar",
    "voz firme, sin gritar",
    "a 1-2 metros del micrófono",
]


def input_device_index(audio: pyaudio.PyAudio) -> int | None:
    configured = os.environ.get("AESTER_MIC_DEVICE_INDEX", "").strip()
    if configured:
        return int(configured)
    devices: list[tuple[int, str]] = []
    for index in range(audio.get_device_count()):
        info = audio.get_device_info_by_index(index)
        if int(info.get("maxInputChannels") or 0) > 0:
            devices.append((index, str(info.get("name") or f"device-{index}")))
    physical = [
        item
        for item in devices
        if not any(marker in item[1].lower() for marker in ("mapper", "asignador", "primary", "primario"))
    ]
    return (physical or devices or [(None, "default")])[0][0]


def record(audio: pyaudio.PyAudio, device_index: int | None) -> bytes:
    stream = audio.open(
        format=FORMAT,
        channels=CHANNELS,
        rate=RATE,
        input=True,
        input_device_index=device_index,
        frames_per_buffer=CHUNK,
    )
    frames: list[bytes] = []
    try:
        for _ in range(int(RATE / CHUNK * DURATION_SECONDS)):
            frames.append(stream.read(CHUNK, exception_on_overflow=False))
    finally:
        stream.stop_stream()
        stream.close()
    return b"".join(frames)


def write_wav(path: Path, audio: pyaudio.PyAudio, pcm: bytes) -> None:
    with wave.open(str(path), "wb") as handle:
        handle.setnchannels(CHANNELS)
        handle.setsampwidth(audio.get_sample_size(FORMAT))
        handle.setframerate(RATE)
        handle.writeframes(pcm)


def signal_levels(pcm: bytes) -> tuple[int, int]:
    samples = array("h")
    samples.frombytes(pcm)
    if not samples:
        return 0, 0
    peak = max(abs(value) for value in samples)
    rms = int(math.sqrt(sum(value * value for value in samples) / len(samples)))
    return rms, peak


def main() -> int:
    parser = argparse.ArgumentParser(description="Captura local de voz real para el hotword Aester.")
    parser.add_argument("--samples", type=int, default=40)
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=ROOT / "tmp" / "hotword_training" / "raw_real",
    )
    parser.add_argument("--consent-local-recording", action="store_true")
    args = parser.parse_args()
    if not args.consent_local_recording:
        parser.error("falta --consent-local-recording; no se grabará audio sin consentimiento explícito")

    sample_count = max(20, min(50, args.samples))
    args.output_dir.mkdir(parents=True, exist_ok=True)
    existing = list(args.output_dir.glob("aester_real_*.wav"))
    if existing:
        raise RuntimeError(
            f"La carpeta ya contiene {len(existing)} WAV. Muévelos o elimínalos antes de una captura nueva."
        )

    audio = pyaudio.PyAudio()
    device_index = input_device_index(audio)
    device = audio.get_device_info_by_index(device_index) if device_index is not None else {}
    records: list[dict] = []
    print("=" * 64)
    print(f'Captura LOCAL autorizada: {sample_count} muestras de "Aester"')
    print(f"Micrófono: {device.get('name', 'predeterminado')} (índice {device_index})")
    print("Cada toma dura 2 s. Enter graba; q cancela sin borrar lo ya capturado.")
    print("Los WAV se borrarán después de verificar la extracción de características.")
    print("=" * 64)
    try:
        index = 1
        while index <= sample_count:
            condition = CONDITIONS[(index - 1) % len(CONDITIONS)]
            command = input(f"\n[{index}/{sample_count}] {condition}. Enter para grabar (q cancela): ").strip().lower()
            if command == "q":
                print("Captura cancelada por el usuario.")
                return 2
            print("1...", end=" ", flush=True)
            time.sleep(1)
            print('DI "Aester" AHORA')
            pcm = record(audio, device_index)
            rms, peak = signal_levels(pcm)
            if rms < 120 or peak < 500:
                print(f"Toma demasiado silenciosa (RMS={rms}, pico={peak}); se repetirá.")
                continue
            path = args.output_dir / f"aester_real_{index:03d}.wav"
            write_wav(path, audio, pcm)
            print(f"OK · RMS={rms} · pico={peak}")
            records.append(
                {
                    "sample": index,
                    "file": path.name,
                    "condition": condition,
                    "duration_seconds": DURATION_SECONDS,
                    "sample_rate_hz": RATE,
                    "rms": rms,
                    "peak": peak,
                    "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
                }
            )
            index += 1
    finally:
        audio.terminate()

    manifest = {
        "consent": "explicit_local_recording_authorized_in_codex_task",
        "captured_at_utc": datetime.now(timezone.utc).isoformat(),
        "wake_word": "Aester",
        "sample_count": len(records),
        "audio_local_only": True,
        "raw_retention": "delete_after_verified_feature_extraction",
        "device_index": device_index,
        "device_name": device.get("name", "default"),
        "samples": records,
    }
    manifest_path = args.output_dir.parent / "raw_real_manifest.json"
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"\nCaptura completa: {len(records)}/{sample_count}. Manifiesto: {manifest_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
