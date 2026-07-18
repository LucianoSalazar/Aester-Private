from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from presence.hotword import HotwordService, contains_aester  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser(description="Valida el failover local a Faster Whisper.")
    parser.add_argument(
        "--dataset-dir",
        type=Path,
        default=ROOT / "tmp" / "hotword_training" / "kokoro_dataset",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=ROOT / "runtime" / "presence_hotword_fallback_validation.json",
    )
    args = parser.parse_args()
    service = HotwordService(ROOT)
    initial_provider = service.provider
    if initial_provider != "openwakeword":
        raise RuntimeError(f"Proveedor inicial inesperado: {initial_provider}")
    if not service._activate_fallback("forced_local_validation"):
        raise RuntimeError("No se pudo activar un respaldo")
    if service.provider != "faster-whisper-local":
        raise RuntimeError(f"El respaldo activo no es Faster Whisper: {service.provider}")

    paths = sorted((args.dataset_dir / "positive_test").glob("*.wav"))[:5]
    cases: list[dict] = []
    for path in paths:
        transcript = service.stt.transcribe_bytes(path.read_bytes())
        metadata = service.stt.get_last_transcription_metadata()
        cases.append(
            {
                "file": path.name,
                "transcript": transcript,
                "detected": contains_aester(transcript),
                "actual_stt_provider": metadata.get("provider"),
                "language": metadata.get("language"),
                "language_probability": metadata.get("language_probability"),
            }
        )
    faster_whisper_cases = sum(item["actual_stt_provider"] == "faster_whisper" for item in cases)
    detected = sum(item["detected"] for item in cases)
    evidence = {
        "test": "presence_hotword_forced_faster_whisper_fallback",
        "completed_at_utc": datetime.now(timezone.utc).isoformat(),
        "audio_local_only": True,
        "audio_persisted_by_test": False,
        "initial_provider": initial_provider,
        "fallback_provider": service.provider,
        "fallback_reason": service.fallback_reason,
        "cases": cases,
        "faster_whisper_processed": faster_whisper_cases,
        "attempts": len(cases),
        "detected": detected,
        "recall": round(detected / len(cases), 6),
        "passed": faster_whisper_cases == len(cases),
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(evidence, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(evidence, ensure_ascii=False))
    return 0 if evidence["passed"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
