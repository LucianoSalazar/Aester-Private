from __future__ import annotations

import audioop
import json
import os
from pathlib import Path
import sys
import tempfile
import wave

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from desktop_app.voice.silero_vad import SileroVoiceActivityDetector  # noqa: E402


def read_pcm16(path: Path) -> bytes:
    with wave.open(str(path), "rb") as handle:
        channels = handle.getnchannels()
        width = handle.getsampwidth()
        rate = handle.getframerate()
        data = handle.readframes(handle.getnframes())
    if channels > 1:
        data = audioop.tomono(data, width, 0.5, 0.5)
    if width != 2:
        data = audioop.lin2lin(data, width, 2)
    if rate != 16000:
        data, _state = audioop.ratecv(data, 2, 1, rate, 16000, None)
    return data


vad_cases = []
voice_files = list((ROOT / "tmp" / "hotword_training" / "kokoro_dataset" / "positive_test").glob("*.wav"))[:10]
assert len(voice_files) == 10
for voice_file in voice_files:
    vad = SileroVoiceActivityDetector(16000, silence_timeout_ms=500)
    stream = (b"\0" * 16000) + read_pcm16(voice_file) + (b"\0" * 32000)
    started = False
    ended = False
    for offset in range(0, len(stream), 2048):
        decision = vad.process_pcm16(stream[offset:offset + 2048])
        started = started or decision.speech_started
        ended = ended or decision.speech_ended
    assert started and ended, voice_file.name
    vad_cases.append({"file": voice_file.name, "start": started, "end": ended})

os.environ["AESTER_TTS_PROVIDER"] = "kokoro"
from desktop_app.voice.tts_provider import TTSProvider  # noqa: E402

tts = TTSProvider()
status = tts.get_status()
assert status["provider"] == "kokoro"
assert status["primary_available"] is True
assert status["fallbacks"]["edge_tts"] is True
assert status["fallbacks"]["pyttsx3"] is True

audio_path = Path(tempfile.gettempdir()) / "aester_phase5_test.wav"
result = tts._kokoro_worker.synthesize("Hola, soy Aester.", audio_path, tts.kokoro_voice, 1.0, timeout=90)
with wave.open(str(audio_path), "rb") as handle:
    assert handle.getnchannels() == 1
    assert handle.getframerate() == 24000
    assert handle.getnframes() > 1000
audio_path.unlink(missing_ok=True)

class FailingWorker:
    def synthesize(self, *_args, **_kwargs):
        raise RuntimeError("simulated kokoro failure")


tts._kokoro_worker = FailingWorker()

async def fake_edge(_text, output):
    output.write_bytes(b"0" * 2000)


tts._generate_edge_audio = fake_edge
tts._play_mp3 = lambda _path: None
assert tts.speak("Prueba de fallback") is True
assert tts.last_fallback == "edge_tts"

os.environ["AESTER_TTS_PROVIDER"] = "pyttsx3"
from desktop_app.voice.voice_engine import NativeVoiceEngine  # noqa: E402

engine = NativeVoiceEngine(ROOT, "http://127.0.0.1:9999")
stops = {"count": 0}
engine.tts.stop = lambda: stops.__setitem__("count", stops["count"] + 1)
engine.get_status = lambda: {"capture": {"available": True}, "stt": {"available": True, "message": "ready"}}
engine._run_push_to_talk = lambda _callback, _event: None
started = engine.start_push_to_talk(lambda _payload: None)
assert started["success"] is True
assert stops["count"] == 1

print(json.dumps({
    "ok": True,
    "vad_cases": len(vad_cases),
    "kokoro": {"voice": tts.kokoro_voice, "samples": result["samples"], "sample_rate": result["sample_rate"]},
    "fallback": tts.last_fallback,
    "barge_in_stop_calls": stops["count"],
}, ensure_ascii=False))
