from __future__ import annotations

import audioop
import contextlib
import io
import os
import time
import wave
from pathlib import Path
from threading import Event, Lock

from .stt_debug_log import log_voice_debug
from .silero_vad import SileroVoiceActivityDetector


class AudioCaptureError(RuntimeError):
    def __init__(self, message: str, public_message: str | None = None):
        super().__init__(message)
        self.public_message = public_message or message


class AudioCapture:
    def __init__(self, sample_rate: int = 16000, channels: int = 1, chunk_size: int = 1024):
        self.sample_rate = sample_rate
        self.channels = channels
        self.chunk_size = chunk_size
        self.sample_width = 2
        self.initial_silence_timeout_ms = int(
            os.environ.get("AESTER_VOICE_INITIAL_SILENCE_MS", "3000") or "3000"
        )
        self.device_cache_seconds = float(
            os.environ.get("AESTER_AUDIO_DEVICE_CACHE_SECONDS", "60") or "60"
        )
        self._device_cache: list[dict] = []
        self._device_cache_at = 0.0
        self._device_cache_lock = Lock()
        self.last_input_device: dict = {}
        self.vad_enabled = os.environ.get("AESTER_SILERO_VAD", "true").strip().lower() not in {"0", "false", "no", "off"}

    def _input_device_index(self, audio) -> int | None:
        configured = os.environ.get("AESTER_MIC_DEVICE_INDEX", "").strip()
        if configured:
            index = int(configured)
            self.last_input_device = {"index": index, "name": "configured"}
            return index
        candidates = self._cached_devices()
        if not candidates:
            candidates = self._enumerate_input_devices(audio)
            self._store_device_cache(candidates)
        physical = [item for item in candidates if not any(
            marker in item["name"].lower()
            for marker in ("asignador", "primary", "primario", "mapper")
        )]
        selected = (physical or candidates or [{}])[0]
        self.last_input_device = dict(selected)
        return selected.get("index")

    def is_available(self) -> bool:
        try:
            import pyaudio  # noqa: F401
            return True
        except Exception:
            return False

    def list_input_devices(self) -> list[dict]:
        if not self.is_available():
            return []
        cached = self._cached_devices()
        if cached:
            return cached
        import pyaudio

        audio = pyaudio.PyAudio()
        try:
            devices = self._enumerate_input_devices(audio)
            self._store_device_cache(devices)
            return [dict(item) for item in devices]
        finally:
            audio.terminate()

    def _cached_devices(self) -> list[dict]:
        with self._device_cache_lock:
            fresh = time.monotonic() - self._device_cache_at <= self.device_cache_seconds
            return [dict(item) for item in self._device_cache] if fresh else []

    def _store_device_cache(self, devices: list[dict]) -> None:
        with self._device_cache_lock:
            self._device_cache = [dict(item) for item in devices]
            self._device_cache_at = time.monotonic()

    def _enumerate_input_devices(self, audio) -> list[dict]:
        devices = []
        for idx in range(audio.get_device_count()):
            info = audio.get_device_info_by_index(idx)
            if int(info.get("maxInputChannels", 0)) <= 0:
                continue
            devices.append({
                "index": idx,
                "name": info.get("name", f"Input {idx}"),
                "channels": int(info.get("maxInputChannels", 0)),
                "sample_rate": int(info.get("defaultSampleRate", self.sample_rate)),
            })
        return devices

    def capture_to_wav(
        self,
        output_path: Path,
        *,
        max_seconds: int = 12,
        silence_timeout_ms: int = 1500,
        cancel_event: Event | None = None,
    ) -> Path:
        wav_bytes = self.capture_to_wav_bytes(
            max_seconds=max_seconds,
            silence_timeout_ms=silence_timeout_ms,
            cancel_event=cancel_event,
        )
        output_path = Path(output_path)
        output_path.parent.mkdir(parents=True, exist_ok=True)
        output_path.write_bytes(wav_bytes)
        return output_path

    def capture_to_wav_bytes(
        self,
        *,
        max_seconds: int = 12,
        silence_timeout_ms: int = 1800,
        require_voice: bool = True,
        cancel_event: Event | None = None,
    ) -> bytes:
        if not self.is_available():
            raise AudioCaptureError(
                "pyaudio missing",
                "No pude acceder al microfono nativo. Puedes seguir escribiendo.",
            )

        import pyaudio

        cancel_event = cancel_event or Event()
        audio = pyaudio.PyAudio()
        stream = None
        frames: list[bytes] = []
        max_chunks = max(1, int((self.sample_rate / self.chunk_size) * max_seconds))
        silence_chunks_limit = max(1, int((self.sample_rate / self.chunk_size) * (silence_timeout_ms / 1000)))
        initial_silence_chunks_limit = max(
            1,
            int((self.sample_rate / self.chunk_size) * (self.initial_silence_timeout_ms / 1000)),
        )
        silence_chunks = 0
        heard_voice = False
        silence_threshold = 450
        silero = SileroVoiceActivityDetector(self.sample_rate, silence_timeout_ms) if self.vad_enabled and SileroVoiceActivityDetector.is_available() else None
        start = time.perf_counter()
        input_device_index = self._input_device_index(audio)

        try:
            log_voice_debug(
                "audio.capture_start",
                sample_rate=self.sample_rate,
                channels=self.channels,
                sample_width=self.sample_width,
                max_seconds=max_seconds,
                silence_timeout_ms=silence_timeout_ms,
                initial_silence_timeout_ms=self.initial_silence_timeout_ms,
                require_voice=require_voice,
                input_device_index=input_device_index,
            )
            stream = audio.open(
                format=pyaudio.paInt16,
                channels=self.channels,
                rate=self.sample_rate,
                input=True,
                input_device_index=input_device_index,
                frames_per_buffer=self.chunk_size,
            )

            for _ in range(max_chunks):
                if cancel_event.is_set():
                    break
                data = stream.read(self.chunk_size, exception_on_overflow=False)
                frames.append(data)
                if silero is not None:
                    decision = silero.process_pcm16(data)
                    heard_voice = heard_voice or decision.speech_started or decision.is_speech
                    if decision.speech_ended:
                        break
                else:
                    rms = audioop.rms(data, self.sample_width)
                    if rms >= silence_threshold:
                        heard_voice = True
                        silence_chunks = 0
                    elif heard_voice:
                        silence_chunks += 1
                        if silence_chunks >= silence_chunks_limit:
                            break
                if not heard_voice and len(frames) >= initial_silence_chunks_limit:
                    break

            if cancel_event.is_set():
                raise AudioCaptureError("capture cancelled", "Escucha cancelada.")
            if not frames:
                raise AudioCaptureError("no audio captured", "No pude capturar audio del microfono.")
            if require_voice and not heard_voice:
                log_voice_debug(
                    "audio.no_voice_detected",
                    sample_rate=self.sample_rate,
                    channels=self.channels,
                    frames=len(frames),
                )
                raise AudioCaptureError(
                    "no voice detected",
                    "No detecte una frase clara. Puedes intentar de nuevo o escribir.",
                )

            self.sample_width = audio.get_sample_size(pyaudio.paInt16)
            wav_bytes = self.frames_to_wav_bytes(frames)
            duration_seconds = len(frames) * self.chunk_size / self.sample_rate
            log_voice_debug(
                "audio.capture_done",
                sample_rate=self.sample_rate,
                channels=self.channels,
                sample_width=self.sample_width,
                duration_seconds=round(duration_seconds, 2),
                elapsed_ms=round((time.perf_counter() - start) * 1000),
                size_bytes=len(wav_bytes),
                frames=len(frames),
                heard_voice=heard_voice,
                vad_provider="silero" if silero is not None else "rms_fallback",
            )
            return wav_bytes
        except AudioCaptureError:
            log_voice_debug("audio.capture_error", error="capture_error")
            raise
        except Exception as exc:
            log_voice_debug("audio.capture_error", error=str(exc))
            raise AudioCaptureError(
                f"audio capture failed: {exc}",
                "No pude acceder al microfono. Puedes seguir escribiendo.",
            ) from exc
        finally:
            if stream is not None:
                with contextlib.suppress(Exception):
                    stream.stop_stream()
                with contextlib.suppress(Exception):
                    stream.close()
            audio.terminate()

    def frames_to_wav_bytes(self, frames: list[bytes]) -> bytes:
        buffer = io.BytesIO()
        with wave.open(buffer, "wb") as handle:
            handle.setnchannels(self.channels)
            handle.setsampwidth(self.sample_width)
            handle.setframerate(self.sample_rate)
            handle.writeframes(b"".join(frames))
        return buffer.getvalue()

    def capture_streaming_to_wav(
        self,
        output_path: Path,
        *,
        on_chunk=None,
        max_seconds: int = 18,
        partial_chunk_seconds: float = 1.5,
        final_silence_ms: int = 1400,
        cancel_event: Event | None = None,
    ) -> Path:
        if not self.is_available():
            raise AudioCaptureError(
                "pyaudio missing",
                "No pude acceder al microfono nativo. Puedes seguir escribiendo.",
            )

        import pyaudio

        output_path = Path(output_path)
        output_path.parent.mkdir(parents=True, exist_ok=True)
        cancel_event = cancel_event or Event()
        audio = pyaudio.PyAudio()
        stream = None
        frames: list[bytes] = []
        chunk_frames: list[bytes] = []
        max_chunks = max(1, int((self.sample_rate / self.chunk_size) * max_seconds))
        partial_chunks = max(1, int((self.sample_rate / self.chunk_size) * partial_chunk_seconds))
        silence_chunks_limit = max(1, int((self.sample_rate / self.chunk_size) * (final_silence_ms / 1000)))
        silence_chunks = 0
        heard_voice = False
        silence_threshold = 450
        silero = SileroVoiceActivityDetector(self.sample_rate, final_silence_ms) if self.vad_enabled and SileroVoiceActivityDetector.is_available() else None

        try:
            stream = audio.open(
                format=pyaudio.paInt16,
                channels=self.channels,
                rate=self.sample_rate,
                input=True,
                frames_per_buffer=self.chunk_size,
            )

            for chunk_index in range(max_chunks):
                if cancel_event.is_set():
                    break
                data = stream.read(self.chunk_size, exception_on_overflow=False)
                frames.append(data)
                chunk_frames.append(data)
                if silero is not None:
                    decision = silero.process_pcm16(data)
                    heard_voice = heard_voice or decision.speech_started or decision.is_speech
                else:
                    rms = audioop.rms(data, self.sample_width)
                    if rms >= silence_threshold:
                        heard_voice = True
                        silence_chunks = 0
                    elif heard_voice:
                        silence_chunks += 1

                if on_chunk and len(chunk_frames) >= partial_chunks:
                    try:
                        elapsed = (chunk_index + 1) * self.chunk_size / self.sample_rate
                        on_chunk(self.frames_to_wav_bytes(chunk_frames[:]), elapsed)
                    except Exception:
                        pass
                    chunk_frames = []

                if silero is not None and decision.speech_ended:
                    break
                if silero is None and heard_voice and silence_chunks >= silence_chunks_limit:
                    break

            if cancel_event.is_set():
                raise AudioCaptureError("capture cancelled", "Escucha cancelada.")
            if not frames:
                raise AudioCaptureError("no audio captured", "No pude capturar audio del microfono.")

            with wave.open(str(output_path), "wb") as handle:
                handle.setnchannels(self.channels)
                handle.setsampwidth(audio.get_sample_size(pyaudio.paInt16))
                handle.setframerate(self.sample_rate)
                handle.writeframes(b"".join(frames))
            return output_path
        except AudioCaptureError:
            raise
        except Exception as exc:
            raise AudioCaptureError(
                f"audio capture failed: {exc}",
                "No pude acceder al microfono. Puedes seguir escribiendo.",
            ) from exc
        finally:
            if stream is not None:
                with contextlib.suppress(Exception):
                    stream.stop_stream()
                with contextlib.suppress(Exception):
                    stream.close()
            audio.terminate()
