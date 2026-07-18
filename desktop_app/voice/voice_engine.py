from __future__ import annotations

import os
import tempfile
import threading
from pathlib import Path
from typing import Callable

import requests

from .audio_capture import AudioCapture, AudioCaptureError
from .stt_provider import STTProvider, STTProviderError
from .stt_debug_log import log_voice_debug
from .tts_provider import TTSProvider, TTSProviderError
from .voice_state import VoiceStateStore


VoiceCallback = Callable[[dict], None]


def env_bool(name: str, fallback: bool = False) -> bool:
    value = os.environ.get(name)
    if value is None or value == "":
        return fallback
    return value.strip().lower() in {"1", "true", "yes", "on"}


def extract_aester_text(payload: dict) -> str:
    if not isinstance(payload, dict):
        return ""
    for key in ("texto", "text", "response", "reply", "answer", "message"):
        value = payload.get(key)
        if isinstance(value, (str, int, float)) and str(value).strip():
            return str(value).strip()
    return ""


class NativeVoiceEngine:
    def __init__(self, root: Path, backend_url: str):
        self.root = Path(root)
        self.backend_url = backend_url.rstrip("/")
        self.state = VoiceStateStore()
        self.capture = AudioCapture()
        self.stt = STTProvider(self.root)
        self.tts = TTSProvider()
        self.mode = os.environ.get("AESTER_VOICE_MODE", "native_desktop")
        self.capture_mode = os.environ.get("AESTER_VOICE_CAPTURE_MODE", "push_to_talk")
        self.auto_send = env_bool("AESTER_VOICE_AUTO_SEND", False)
        self.streaming_transcript = env_bool("AESTER_VOICE_STREAMING_TRANSCRIPT", False)
        self.partial_chunk_seconds = float(os.environ.get("AESTER_VOICE_PARTIAL_CHUNK_SECONDS", "1.5") or "1.5")
        self.max_record_seconds = int(os.environ.get("AESTER_VOICE_MAX_RECORD_SECONDS", "18") or "18")
        self.silence_timeout_ms = int(os.environ.get("AESTER_VOICE_FINAL_SILENCE_MS", os.environ.get("AESTER_VOICE_SILENCE_TIMEOUT_MS", "1800")) or "1800")
        self.tts_enabled = env_bool("AESTER_VOICE_TTS_ENABLED", True)
        self.interrupt_tts_on_new_input = env_bool("AESTER_TTS_INTERRUPT_ON_NEW_INPUT", True)
        self._lock = threading.Lock()
        self._worker: threading.Thread | None = None
        self._cancel_event = threading.Event()
        self._partial_lock = threading.Lock()
        self._partial_worker_running = False

    def get_status(self) -> dict:
        stt_status = self.stt.get_status()
        tts_status = self.tts.get_status()
        capture_available = self.capture.is_available()
        return {
            "mode": self.mode,
            "capture_mode": self.capture_mode,
            "auto_send": self.auto_send,
            "streaming_transcript": self.streaming_transcript,
            "safe_final_mode": True,
            "partial_chunk_seconds": self.partial_chunk_seconds,
            "max_record_seconds": self.max_record_seconds,
            "silence_timeout_ms": self.silence_timeout_ms,
            "tts_enabled": self.tts_enabled,
            "conversation_loop_ready": True,
            "conversation_loop_enabled": self.capture_mode == "conversation_loop",
            "web_speech_used": False,
            "windows_h_used": False,
            "capture": {
                "available": capture_available,
                "provider": "pyaudio",
                "devices": self.capture.list_input_devices()[:8] if capture_available else [],
            },
            "stt": stt_status,
            "tts": tts_status,
            "state": self.state.snapshot(),
            "ready": bool(capture_available and stt_status["available"]),
            "message": self._status_message(capture_available, stt_status, tts_status),
            "elevenlabs": {
                "enabled": env_bool("ELEVENLABS_ENABLED", False),
                "configured": bool(os.environ.get("ELEVENLABS_API_KEY", "").strip()),
                "model_id": os.environ.get("ELEVENLABS_MODEL_ID", "eleven_multilingual_v2"),
                "max_chars_per_request": int(os.environ.get("ELEVENLABS_MAX_CHARS_PER_REQUEST", "600") or "600"),
                "daily_char_limit": int(os.environ.get("ELEVENLABS_DAILY_CHAR_LIMIT", "3000") or "3000"),
            },
        }

    def configure_preferences(self, settings: dict) -> dict:
        settings = settings if isinstance(settings, dict) else {}
        self.tts_enabled = settings.get("ttsEnabled", self.tts_enabled) is not False
        self.interrupt_tts_on_new_input = settings.get("bargeIn", self.interrupt_tts_on_new_input) is not False
        conversation_mode = settings.get("conversationMode", False) is True
        self.capture_mode = "conversation_loop" if conversation_mode else "push_to_talk"
        self.auto_send = conversation_mode
        self.tts.configure(volume=settings.get("volume"), rate=settings.get("rate"))
        return {"success": True, "message": "Preferencias de voz aplicadas.", "status": self.get_status()}

    def _status_message(self, capture_available: bool, stt_status: dict, tts_status: dict) -> str:
        if not capture_available:
            return "No pude acceder al microfono nativo. Puedes seguir escribiendo."
        if not stt_status["available"]:
            return stt_status["message"]
        if self.tts_enabled and not tts_status["available"]:
            return "STT listo; TTS nativo no disponible."
        return "Voz nativa lista."

    def start_push_to_talk(self, callback: VoiceCallback) -> dict:
        with self._lock:
            if self._worker and self._worker.is_alive():
                return {
                    "success": False,
                    "message": "Ya estoy escuchando.",
                    "state": self.state.snapshot(),
                }

            status = self.get_status()
            if not status["capture"]["available"]:
                payload = self._error("No pude acceder al microfono nativo. Puedes seguir escribiendo.")
                callback(payload)
                self.state.set("idle", "Listo", last_error=payload["message"])
                return {"success": False, "message": payload["message"], "status": status}
            if not status["stt"]["available"]:
                payload = self._error(status["stt"]["message"])
                callback(payload)
                self.state.set("idle", "Listo", last_error=payload["message"])
                return {"success": False, "message": payload["message"], "status": status}

            if self.interrupt_tts_on_new_input:
                self.tts.stop()
            self._cancel_event = threading.Event()
            self._worker = threading.Thread(
                target=self._run_push_to_talk,
                args=(callback, self._cancel_event),
                name="aester-native-voice",
                daemon=True,
            )
            self._worker.start()
            payload = self._event("listening", "Escuchando...")
            callback(payload)
            return {"success": True, "message": "Escuchando...", "state": self.state.snapshot()}

    def cancel(self, callback: VoiceCallback | None = None) -> dict:
        self._cancel_event.set()
        self.tts.stop()
        payload = self._event("idle", "Listo")
        if callback:
            callback(payload)
        return {"success": True, "message": "Escucha cancelada.", "state": self.state.snapshot()}

    def speak_text(self, text: str, callback: VoiceCallback | None = None) -> dict:
        if not self.tts_enabled:
            return {"success": False, "message": "TTS desactivado."}
        if not self.tts.is_available():
            return {"success": False, "message": self.tts.get_status()["message"]}

        def worker():
            try:
                if callback:
                    callback(self._event("speaking", "Hablando..."))
                self.tts.speak(text)
                if callback:
                    callback(self._event("idle", "Listo"))
            except TTSProviderError as exc:
                if callback:
                    callback(self._error(exc.public_message))

        threading.Thread(target=worker, name="aester-native-tts", daemon=True).start()
        return {"success": True, "message": "Hablando..."}

    def _run_push_to_talk(self, callback: VoiceCallback, cancel_event: threading.Event) -> None:
        try:
            while not cancel_event.is_set():
                callback(self._event("listening", "Escuchando..."))
                wav_bytes = self.capture.capture_to_wav_bytes(
                    max_seconds=self.max_record_seconds,
                    silence_timeout_ms=self.silence_timeout_ms,
                    cancel_event=cancel_event,
                )
                if cancel_event.is_set():
                    callback(self._event("idle", "Listo"))
                    break

                callback(self._event("transcribing_final", "Transcribiendo..."))
                transcript = self.stt.transcribe_bytes(wav_bytes)
                callback({
                    "type": "transcript",
                    "state": "idle",
                    "text": transcript,
                    "message": transcript,
                    "final": True,
                    "autoSend": self.auto_send,
                })
                log_voice_debug(
                    "voice.state_sent",
                    state="transcript",
                    final=True,
                    auto_send=self.auto_send,
                    text_preview=transcript[:120],
                )
                callback(self._event("idle", "Listo", transcript=transcript))

                if not self.auto_send:
                    break

                callback(self._event("thinking", "Pensando...", transcript=transcript))
                response_text, spoken_text = self._send_to_chat(transcript)
                callback({
                    "type": "response",
                    "state": "thinking",
                    "text": response_text,
                    "message": response_text,
                    "transcript": transcript,
                    "spokenResponse": spoken_text,
                })

                if self.tts_enabled and spoken_text and self.tts.is_available():
                    callback(self._event("speaking", "Hablando...", transcript=transcript, response=response_text))
                    try:
                        self.tts.speak(spoken_text)
                    except TTSProviderError as exc:
                        callback(self._error(exc.public_message))

                callback(self._event("idle", "Listo", transcript=transcript, response=response_text))
                if self.capture_mode != "conversation_loop":
                    break
        except (AudioCaptureError, STTProviderError) as exc:
            callback(self._error(exc.public_message))
        except Exception as exc:
            callback(self._error(f"No pude procesar la voz: {str(exc)[:120]}"))
        finally:
            self.state.set("idle", "Listo")

    def _start_partial_transcription(self, wav_bytes: bytes, elapsed: float, callback: VoiceCallback) -> None:
        with self._partial_lock:
            if self._partial_worker_running:
                return
            self._partial_worker_running = True

        def worker() -> None:
            try:
                text = self.stt.transcribe_chunk(wav_bytes)
                if text:
                    callback({
                        "type": "partial_transcript",
                        "state": "transcribing_partial",
                        "text": text,
                        "message": text,
                        "elapsed_seconds": round(elapsed, 2),
                    })
            except Exception:
                pass
            finally:
                with self._partial_lock:
                    self._partial_worker_running = False

        threading.Thread(target=worker, name="aester-partial-stt", daemon=True).start()

    def _send_to_chat(self, transcript: str) -> tuple[str, str]:
        response = requests.post(
            f"{self.backend_url}/api/chat",
            json={"message": transcript, "source": "desktop-native-voice"},
            timeout=35,
        )
        payload = response.json()
        if not response.ok:
            raise RuntimeError(str(payload.get("error") or "chat failed")[:140])
        text = extract_aester_text(payload)
        spoken = payload.get("spokenResponse") or text
        return (text or "Listo.", spoken or "Listo.")

    def _event(self, state: str, message: str, transcript: str = "", response: str = "") -> dict:
        extra = {}
        if transcript:
            extra["last_transcript"] = transcript
        if response:
            extra["last_response"] = response
        snapshot = self.state.set(state, message, **extra)
        payload = {
            "type": "state",
            "state": state,
            "message": message,
            "transcript": transcript,
            "response": response,
            "snapshot": snapshot,
        }
        log_voice_debug(
            "voice.state_sent",
            state=state,
            message=message,
            transcript_preview=transcript[:120],
        )
        return payload

    def _error(self, message: str) -> dict:
        snapshot = self.state.set("error", message, last_error=message)
        log_voice_debug("voice.state_sent", state="error", message=message)
        return {
            "type": "error",
            "state": "error",
            "message": message,
            "snapshot": snapshot,
        }
