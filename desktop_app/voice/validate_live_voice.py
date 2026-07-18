from __future__ import annotations

import json
import os
import sys
import time
import winsound
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT / "desktop_app") not in sys.path:
    sys.path.insert(0, str(ROOT / "desktop_app"))

from voice.audio_capture import AudioCapture
from voice.stt_provider import STTProvider
from voice.tts_provider import TTSProvider

PHRASES = [
    "Aester, ¿me escuchas?",
    "Abre Spotify y busca música para concentrarme.",
    "Recuérdame terminar mi nota mañana a las diez.",
    "¿Qué tengo pendiente para hoy?",
    "Aester, te necesito.",
]
INTENTS = [
    (("aester",), ("escuch",)),
    (("spotify",), ("busca",), ("concentr",)),
    (("recuerd",), ("nota", "minota"), ("mañana",), ("diez", "10")),
    (("pendiente",), ("hoy",)),
    (("aester",), ("necesito",)),
]


def fold(text: str) -> str:
    return text.lower().replace("é", "e").replace("á", "a").replace("í", "i").replace("ó", "o").replace("ú", "u").replace("ñ", "n")


def main() -> int:
    output = ROOT / "runtime" / "coordination" / "stt-validation.json"
    output.parent.mkdir(parents=True, exist_ok=True)
    capture = AudioCapture(sample_rate=16000, channels=1, chunk_size=1024)
    stt = STTProvider(ROOT)
    results = []
    print("VALIDACION HUMANA DE VOZ AESTER", flush=True)
    print("Di cada frase despues del pitido. Habla claro y a volumen normal.\n", flush=True)
    for index, phrase in enumerate(PHRASES):
        print(f"{index + 1}/5: {phrase}", flush=True)
        winsound.Beep(880, 250)
        wav = capture.capture_to_wav_bytes(max_seconds=14, silence_timeout_ms=2400)
        transcript = stt.transcribe_bytes(wav)
        normalized = fold(transcript)
        understood = all(any(fold(word) in normalized for word in alternatives) for alternatives in INTENTS[index])
        results.append({"phrase": phrase, "transcript": transcript, "intent_understood": understood})
        print(f"TRANSCRIPCION: {transcript}\n", flush=True)
        time.sleep(1)

    score = sum(item["intent_understood"] for item in results)
    cycle = {"ok": False, "response": "", "spoken": False}
    try:
        reply = requests.post(
            "http://127.0.0.1:9999/api/chat",
            json={"message": results[-1]["transcript"], "source": "voice-live-validation"},
            timeout=40,
        )
        payload = reply.json()
        response = next((str(payload.get(key, "")).strip() for key in ("spokenResponse", "response", "reply", "answer", "message") if payload.get(key)), "")
        spoken = bool(response and TTSProvider().speak(response))
        cycle = {"ok": bool(reply.ok and response and spoken), "response": response, "spoken": spoken}
    except Exception as exc:
        cycle = {"ok": False, "response": "", "spoken": False, "error": str(exc)[:180]}

    payload = {"tested_at": time.strftime("%Y-%m-%dT%H:%M:%S"), "score": score, "results": results, "cycle": cycle}
    output.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(payload, ensure_ascii=False, indent=2), flush=True)
    print("\nPrueba terminada. Puedes cerrar esta ventana.", flush=True)
    time.sleep(8)
    return 0 if score >= 4 and cycle["ok"] else 2


if __name__ == "__main__":
    raise SystemExit(main())
