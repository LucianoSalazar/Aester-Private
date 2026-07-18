from __future__ import annotations

import audioop
import io
import os
import time
import wave
from typing import Any, Callable

import requests

from desktop_app.voice.voice_engine import NativeVoiceEngine, extract_aester_text
from presence.commands import classify_presence_command
from presence.semantic import assess_stt_transcript, split_wake_prefix


TelemetryCallback = Callable[[str, dict[str, Any]], None]
REPEAT_REQUEST = "No alcance a entenderte con suficiente claridad. Puedes repetirlo?"


class _Proxy:
    def __init__(self, delegate, emit: TelemetryCallback) -> None:
        self._delegate = delegate
        self._emit = emit

    def __getattr__(self, name: str):
        return getattr(self._delegate, name)


class CaptureProbe(_Proxy):
    def __init__(self, delegate, emit: TelemetryCallback) -> None:
        super().__init__(delegate, emit)
        self._command_preroll = b""
        self.last_preroll_used = False

    def set_command_preroll(self, wav_bytes: bytes) -> None:
        self._command_preroll = bytes(wav_bytes or b"")

    def capture_to_wav_bytes(self, **kwargs) -> bytes:
        started = time.time_ns() / 1_000_000
        self._emit("recording_start", {"timestamp": started})
        try:
            preroll = self._command_preroll
            self._command_preroll = b""
            if preroll:
                kwargs["require_voice"] = False
            payload = self._delegate.capture_to_wav_bytes(**kwargs)
            self.last_preroll_used = bool(preroll)
            if preroll:
                payload = self._merge_wav(preroll, payload)
            metrics = self._audio_metrics(payload, started)
            metrics["preroll_duration_ms"] = self._wav_duration_ms(preroll)
            self._emit("recording_complete", metrics)
            return payload
        except Exception as exc:
            self._emit("recording_error", {"error": str(exc)[:180]})
            raise

    @staticmethod
    def _wav_duration_ms(payload: bytes) -> float:
        if not payload:
            return 0
        with wave.open(io.BytesIO(payload), "rb") as handle:
            return round(handle.getnframes() / max(1, handle.getframerate()) * 1000, 3)

    @staticmethod
    def _merge_wav(first: bytes, second: bytes) -> bytes:
        parts: list[bytes] = []
        settings = None
        for payload in (first, second):
            with wave.open(io.BytesIO(payload), "rb") as handle:
                current = (handle.getnchannels(), handle.getsampwidth(), handle.getframerate())
                if settings is None:
                    settings = current
                if current != settings:
                    raise ValueError("command preroll audio format mismatch")
                parts.append(handle.readframes(handle.getnframes()))
        output = io.BytesIO()
        with wave.open(output, "wb") as handle:
            handle.setnchannels(settings[0])
            handle.setsampwidth(settings[1])
            handle.setframerate(settings[2])
            handle.writeframes(b"".join(parts))
        return output.getvalue()

    @staticmethod
    def _audio_metrics(payload: bytes, started_ms: float) -> dict[str, Any]:
        with wave.open(io.BytesIO(payload), "rb") as handle:
            rate = handle.getframerate()
            width = handle.getsampwidth()
            channels = handle.getnchannels()
            frames = handle.readframes(handle.getnframes())
        frame_width = max(1, width * channels)
        chunk_frames = 1024
        chunk_bytes = chunk_frames * frame_width
        last_voice_ms = 0.0
        rms_values: list[int] = []
        for index in range(0, len(frames), chunk_bytes):
            chunk = frames[index : index + chunk_bytes]
            rms = audioop.rms(chunk, width) if chunk else 0
            rms_values.append(rms)
            if rms >= 450:
                last_voice_ms = (index / frame_width / rate) * 1000
        audio_duration_ms = (len(frames) / frame_width / rate) * 1000
        ended = time.time_ns() / 1_000_000
        return {
            "timestamp": ended,
            "audio_duration_ms": round(audio_duration_ms, 3),
            "last_voice_activity_ts": round(started_ms + last_voice_ms, 3) if last_voice_ms else 0,
            "silence_detected_ts": ended,
            "audio_rms_mean": round(sum(rms_values) / len(rms_values), 2) if rms_values else 0,
            "audio_rms_peak": max(rms_values, default=0),
        }


class SttProbe(_Proxy):
    def transcribe_bytes(self, wav_bytes: bytes) -> str:
        self._emit("transcription_start", {"timestamp": time.time_ns() / 1_000_000})
        try:
            text = self._delegate.transcribe_bytes(wav_bytes)
            metadata = (
                self._delegate.get_last_transcription_metadata()
                if hasattr(self._delegate, "get_last_transcription_metadata")
                else {}
            )
            self._emit(
                "transcription_complete",
                {
                    "timestamp": time.time_ns() / 1_000_000,
                    "transcript_char_len": len(text),
                    "stt_provider": metadata.get("provider", ""),
                    "stt_confidence": metadata.get("confidence"),
                    "stt_language": metadata.get("language", ""),
                    "stt_language_probability": metadata.get("language_probability"),
                },
            )
            return text
        except Exception as exc:
            self._emit("transcription_error", {"error": str(exc)[:180]})
            raise


class TtsProbe(_Proxy):
    def __init__(self, delegate, emit: TelemetryCallback) -> None:
        super().__init__(delegate, emit)
        self._engine_name = str(getattr(delegate, "provider", "unknown"))
        play = getattr(delegate, "_play_mp3", None)
        if callable(play):
            def measured_play(path):
                self._emit("first_audio", {"timestamp": time.time_ns() / 1_000_000})
                return play(path)

            delegate._play_mp3 = measured_play

    def speak(self, text: str) -> bool:
        self._emit(
            "tts_start",
            {"timestamp": time.time_ns() / 1_000_000, "tts_engine": self._engine_name},
        )
        try:
            return self._delegate.speak(text)
        finally:
            self._emit("tts_complete", {"timestamp": time.time_ns() / 1_000_000})


class InstrumentedVoiceEngine(NativeVoiceEngine):
    """El motor oficial con probes de frontera; no duplica captura, STT, chat ni TTS."""

    def __init__(self, root, backend_url: str) -> None:
        self._telemetry_callback: TelemetryCallback | None = None
        self._http_session = requests.Session()
        self._active_turn_id = ""
        self._active_trigger_type = ""
        self.last_backend_metadata: dict[str, Any] = {}
        super().__init__(root, backend_url)
        self.tts.provider = os.environ.get(
            "AESTER_PRESENCE_TTS_PROVIDER", self.tts.provider
        ).strip().lower() or self.tts.provider
        self.stt.faster_whisper.beam_size = max(
            1,
            min(5, int(os.environ.get("AESTER_PRESENCE_WHISPER_BEAM_SIZE", "1") or "1")),
        )
        self.capture = CaptureProbe(self.capture, self._emit_telemetry)
        self.stt = SttProbe(self.stt, self._emit_telemetry)
        self.tts = TtsProbe(self.tts, self._emit_telemetry)

    def set_telemetry_callback(self, callback: TelemetryCallback | None) -> None:
        self._telemetry_callback = callback

    def set_turn_context(self, turn_id: str, trigger_type: str = "") -> None:
        self._active_turn_id = str(turn_id or "")
        self._active_trigger_type = str(trigger_type or "")

    def set_command_preroll(self, wav_bytes: bytes) -> None:
        self.capture.set_command_preroll(wav_bytes)

    def _emit_telemetry(self, event: str, data: dict[str, Any]) -> None:
        if self._telemetry_callback:
            self._telemetry_callback(event, data)

    def _send_to_chat(self, transcript: str) -> tuple[str, str]:
        # Un intervalo sin voz termina localmente. Nunca se envía una captura
        # vacía al backend ni se provoca una respuesta/TTS no solicitada.
        raw_transcript = str(transcript or "").strip()
        normalized_transcript, wake_prefix_found = split_wake_prefix(raw_transcript)
        if (
            self._active_trigger_type == "hotword"
            and self.capture.last_preroll_used
            and not wake_prefix_found
        ):
            self._emit_telemetry(
                "hotword_verification_failed",
                {"timestamp": time.time_ns() / 1_000_000, "reason": "stt_wake_prefix_missing"},
            )
            return "", ""
        if not normalized_transcript:
            self._emit_telemetry(
                "backend_skipped",
                {"timestamp": time.time_ns() / 1_000_000, "reason": "empty_transcript"},
            )
            return "", ""
        stt_metadata = (
            self.stt.get_last_transcription_metadata()
            if hasattr(self.stt, "get_last_transcription_metadata")
            else {}
        )
        assessment = assess_stt_transcript(normalized_transcript, stt_metadata)
        if not assessment["accepted"]:
            now = time.time_ns() / 1_000_000
            self._emit_telemetry(
                "transcript_rejected",
                {
                    "timestamp": now,
                    "reason": assessment["reason"],
                    "confidence": assessment["confidence"],
                    "threshold": assessment["threshold"],
                    "transcript_char_len": assessment["char_len"],
                    "stt_provider": assessment["provider"],
                },
            )
            self._emit_telemetry(
                "backend_skipped",
                {"timestamp": now, "reason": assessment["reason"]},
            )
            self._emit_telemetry(
                "backend_complete",
                {"timestamp": now, "status": 204, "local": True},
            )
            return REPEAT_REQUEST, REPEAT_REQUEST
        command = classify_presence_command(normalized_transcript)
        if command is not None:
            now = time.time_ns() / 1_000_000
            self._emit_telemetry("intent_start", {"timestamp": now})
            self._emit_telemetry(
                "presence_command",
                {
                    "timestamp": now,
                    "command": command.name,
                    "requires_confirmation": command.requires_confirmation,
                },
            )
            self._emit_telemetry(
                "backend_complete",
                {"timestamp": time.time_ns() / 1_000_000, "status": 204, "local": True},
            )
            return command.response, command.response
        now = time.time_ns() / 1_000_000
        self._emit_telemetry("intent_start", {"timestamp": now})
        self._emit_telemetry("request_sent", {"timestamp": now})
        try:
            response = self._http_session.post(
                f"{self.backend_url}/api/chat",
                json={
                    "message": normalized_transcript,
                    "source": "desktop-native-voice",
                    "voiceMode": True,
                    "brainMode": "fast",
                    "turn_id": self._active_turn_id,
                    "request_id": self._active_turn_id,
                },
                timeout=35,
            )
            payload = response.json()
            if not response.ok:
                raise RuntimeError(str(payload.get("error") or "chat failed")[:140])
            text = extract_aester_text(payload)
            spoken = payload.get("spokenResponse") or text
            result = (text or "Listo.", spoken or "Listo.")
            completed = time.time_ns() / 1_000_000
            route = payload.get("route") if isinstance(payload.get("route"), dict) else {}
            route_data = route.get("data") if isinstance(route.get("data"), dict) else {}
            metadata = {
                "timestamp": completed,
                "turn_id": self._active_turn_id,
                "route_kind": str(route.get("kind") or "unknown")[:80],
                "intent_confidence": route.get("confidence"),
                "action": str(payload.get("action") or route_data.get("action") or "")[:120],
                "action_parameter_keys": sorted(str(key)[:80] for key in route_data.keys()),
                "action_registry": "backend_canonical",
                "handler_invoked": str(payload.get("action") or route_data.get("action") or "")[:120],
                "request_id": str(payload.get("request_id") or "")[:120],
                "http_status": getattr(response, "status_code", 200 if response.ok else 0),
                "model": str(payload.get("model") or "")[:120],
                "provider": str(payload.get("provider") or "")[:40],
                "payload_ok": payload.get("ok") is not False,
                "execution_state": str(payload.get("error_type") or ("success" if payload.get("ok") is not False else "error"))[:80],
                "endpoint": f"{self.backend_url}/api/chat",
            }
            self.last_backend_metadata = metadata
            self._emit_telemetry("backend_metadata", metadata)
            self._emit_telemetry("backend_complete", {"timestamp": completed, "status": 200})
            return result
        except Exception as exc:
            self._emit_telemetry(
                "backend_error",
                {"timestamp": time.time_ns() / 1_000_000, "status": 0, "error": str(exc)[:180]},
            )
            raise
