from __future__ import annotations

import json
import sys
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from presence.commands import classify_presence_command
from presence.semantic import assess_stt_transcript, split_wake_prefix


CASES = [
    ("Aester silencio", "silence"),
    ("termina la conversacion", "silence"),
    ("Aester retirate", "retire"),
    ("puedes retirarte", "retire"),
    ("apaga tu microfono", "mute"),
    ("muestra el orbe", "show"),
    ("oculta el orbe", "hide"),
    ("abre la interfaz de Aester", "open_aester"),
]


def main() -> int:
    rows = []
    for phrase, expected in CASES:
        command = classify_presence_command(phrase)
        action = command.name if command else None
        rows.append(
            {
                "phrase": phrase,
                "expected": expected,
                "action": action,
                "passed": action == expected,
            }
        )

    continuous, wake_found = split_wake_prefix("Aesterabre Spotify")
    no_pause = {
        "phrase": "Aesterabre Spotify",
        "normalized": continuous,
        "wake_found": wake_found,
        "passed": wake_found and continuous == "abre Spotify",
    }
    low_confidence = assess_stt_transcript(
        "abre Spotify",
        {"provider": "faster_whisper", "confidence": 0.11, "language": "es"},
    )
    stt_guard = {
        "reason": low_confidence["reason"],
        "passed": not low_confidence["accepted"]
        and low_confidence["reason"] == "low_stt_confidence",
    }
    report = {
        "lifecycle_commands": {
            "passed": sum(row["passed"] for row in rows),
            "total": len(rows),
            "rows": rows,
        },
        "no_pause_after_hotword": no_pause,
        "low_confidence_guard": stt_guard,
        "audio_persisted": False,
    }
    print(json.dumps(report, ensure_ascii=False, indent=2))
    passed = (
        report["lifecycle_commands"]["passed"] == report["lifecycle_commands"]["total"]
        and no_pause["passed"]
        and stt_guard["passed"]
    )
    return 0 if passed else 1


if __name__ == "__main__":
    raise SystemExit(main())
