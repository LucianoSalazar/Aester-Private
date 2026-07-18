from __future__ import annotations

import json
import subprocess
import sys
import tempfile
import unicodedata
import wave
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from vosk import KaldiRecognizer, Model, SetLogLevel

from presence.hotword import HotwordService
from presence.semantic import split_wake_prefix
from desktop_app.voice.stt_provider import STTProvider


def synthesize(phrase: str, destination: Path) -> None:
    safe_phrase = phrase.replace("'", "''")
    safe_path = str(destination).replace("'", "''")
    command = (
        "Add-Type -AssemblyName System.Speech; "
        "$s=New-Object System.Speech.Synthesis.SpeechSynthesizer; "
        f"$s.SetOutputToWaveFile('{safe_path}'); $s.Speak('{safe_phrase}'); $s.Dispose()"
    )
    subprocess.run(
        ["powershell.exe", "-NoProfile", "-NonInteractive", "-Command", command],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
    )


def recognize(model: Model, path: Path) -> dict:
    results: list[dict] = []
    with wave.open(str(path), "rb") as handle:
        recognizer = KaldiRecognizer(model, handle.getframerate(), json.dumps(["ester", "[unk]"]))
        recognizer.SetWords(True)
        while True:
            frame = handle.readframes(4000)
            if not frame:
                break
            if recognizer.AcceptWaveform(frame):
                results.append(json.loads(recognizer.Result()))
        results.append(json.loads(recognizer.FinalResult()))
    return next((item for item in results if item.get("text")), results[-1])


def comparable(text: str) -> str:
    value = unicodedata.normalize("NFKD", str(text or ""))
    value = "".join(char for char in value if not unicodedata.combining(char))
    return " ".join("".join(char if char.isalnum() else " " for char in value.lower()).split())


def run(output: Path) -> dict:
    SetLogLevel(-1)
    service = HotwordService(ROOT)
    model = Model(str(service.vosk_model_path))
    stt = STTProvider(ROOT)
    stt.faster_whisper.beam_size = 1
    cases = [
        ("Aester", True, ""),
        ("Aester abre Spotify", True, "abre spotify"),
        ("Aester abre Chrome", True, "abre chrome"),
        ("Aester dime la hora", True, "dime la hora"),
        ("Aester silencio", True, "silencio"),
        ("Ester", True, ""),
        ("Esther abre YouTube", True, "abre youtube"),
        ("Aster abre Gmail", True, "abre gmail"),
        ("Hola Aester", True, ""),
        ("Oye Aester abre calendario", True, "abre calendario"),
        ("ruido ambiente", False, None),
        ("quiero hacer esto", False, None),
        ("maestro abre spotify", False, None),
        ("abre spotify", False, None),
        ("asistente abre chrome", False, None),
        ("ayer fui al cine", False, None),
        ("este archivo", False, None),
        ("la temperatura", False, None),
        ("hola amigo", False, None),
        ("dejame tranquilo", False, None),
        ("maestro", False, None),
    ]
    records = []
    with tempfile.TemporaryDirectory(prefix="aester-hotword-validation-") as folder:
        temp = Path(folder)
        for index, (phrase, expected, expected_normalized) in enumerate(cases):
            wav = temp / f"case-{index}.wav"
            synthesize(phrase, wav)
            parsed = recognize(model, wav)
            vosk_candidate = service._vosk_final_is_wakeword(parsed)
            transcript = stt.transcribe_file(wav) if vosk_candidate else ""
            normalized, wake_verified = split_wake_prefix(transcript)
            accepted = bool(vosk_candidate and wake_verified)
            semantic_equivalent = (
                comparable(normalized) == comparable(expected_normalized)
                if expected_normalized is not None else None
            )
            records.append(
                {
                    "case": index + 1,
                    "expected_wakeword": expected,
                    "recognized": str(parsed.get("text") or ""),
                    "stt": transcript,
                    "vosk_candidate": vosk_candidate,
                    "wake_prefix_verified": wake_verified,
                    "normalized": normalized,
                    "expected_normalized": expected_normalized,
                    "stt_semantic_equivalent": semantic_equivalent,
                    "accepted": accepted,
                    "passed": accepted is expected,
                }
            )
    positives = [record for record in records if record["expected_wakeword"]]
    negatives = [record for record in records if not record["expected_wakeword"]]
    recall = sum(record["accepted"] for record in positives) / len(positives)
    false_accept_rate = sum(record["accepted"] for record in negatives) / len(negatives)
    stt_semantic_accuracy = sum(record["stt_semantic_equivalent"] is True for record in positives) / len(positives)
    report = {
        "test": "presence_hotword_synthetic_local",
        "completed_at": datetime.now(timezone.utc).isoformat(),
        "provider": service.provider,
        "model": str(service.vosk_model_path.relative_to(ROOT)),
        "audio_local_only": True,
        "audio_persisted": False,
        "cases": records,
        "synthetic_recall": round(recall, 4),
        "synthetic_false_accept_rate": round(false_accept_rate, 4),
        "synthetic_stt_semantic_accuracy": round(stt_semantic_accuracy, 4),
        "preroll_audio_persisted": False,
        "passed": recall >= 0.9 and stt_semantic_accuracy >= 0.9 and false_accept_rate == 0,
    }
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    return report


if __name__ == "__main__":
    destination = ROOT / "runtime" / "presence_hotword_validation.json"
    result = run(destination)
    print(json.dumps(result, ensure_ascii=False))
    raise SystemExit(0 if result["passed"] else 1)
