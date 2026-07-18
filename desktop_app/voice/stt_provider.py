from __future__ import annotations

import importlib.util
import json
import math
import os
import tempfile
import threading
import time
import wave
from concurrent.futures import ThreadPoolExecutor, TimeoutError
from pathlib import Path

from .stt_debug_log import log_voice_debug


class STTProviderError(RuntimeError):
    def __init__(self, message: str, public_message: str | None = None):
        super().__init__(message)
        self.public_message = public_message or message


def env_bool(name: str, fallback: bool = False) -> bool:
    value = os.environ.get(name)
    if value is None or value == "":
        return fallback
    return value.strip().lower() in {"1", "true", "yes", "on"}


class FasterWhisperSTTProvider:
    def __init__(self):
        self.model_name = os.environ.get("AESTER_WHISPER_MODEL", "base").strip() or "base"
        self.model_path = self._resolve_model_path()
        self.device = os.environ.get("AESTER_WHISPER_DEVICE", "cpu").strip() or "cpu"
        self.compute_type = os.environ.get("AESTER_WHISPER_COMPUTE_TYPE", "int8").strip() or "int8"
        self.language = os.environ.get("AESTER_WHISPER_LANGUAGE", "es").strip() or "es"
        self.beam_size = int(os.environ.get("AESTER_WHISPER_BEAM_SIZE", "5") or "5")
        self.initial_prompt = os.environ.get(
            "AESTER_WHISPER_INITIAL_PROMPT",
            "Conversación en español de Chile con Aester. Spotify. Recuérdame. Pendiente para hoy.",
        ).strip()
        self.vad_filter = env_bool("AESTER_WHISPER_VAD", True)
        self.timeout_seconds = int(os.environ.get("AESTER_WHISPER_TIMEOUT_SECONDS", "55") or "55")
        self._model = None
        self._lock = threading.RLock()
        self._last_error = ""
        self._load_duration_ms = None
        self._loaded_at = ""
        self._preload_started = False
        self.last_transcription_metadata: dict = {}
        if env_bool("AESTER_WHISPER_PRELOAD", True) and self.is_installed():
            self.preload_background()

    def is_installed(self) -> bool:
        return importlib.util.find_spec("faster_whisper") is not None

    def is_available(self) -> bool:
        return self.is_installed()

    def _resolve_model_path(self) -> Path | None:
        raw = os.environ.get("AESTER_WHISPER_MODEL_PATH", "").strip()
        if raw:
            return Path(raw).expanduser()
        local = Path(__file__).resolve().parents[1] / "models" / f"faster-whisper-{self.model_name}"
        if local.exists():
            return local
        return None

    def model_source(self) -> str:
        return str(self.model_path) if self.model_path and self.model_path.exists() else self.model_name

    def get_status(self) -> dict:
        installed = self.is_installed()
        return {
            "provider": "faster_whisper",
            "installed": installed,
            "available": installed,
            "configured": installed,
            "reason": "ready" if installed else "faster_whisper_missing",
            "message": "faster-whisper listo." if installed else "falta instalar faster-whisper.",
            "model": self.model_name,
            "model_source": self.model_source(),
            "model_path_exists": bool(self.model_path and self.model_path.exists()),
            "device": self.device,
            "compute_type": self.compute_type,
            "language": self.language,
            "beam_size": self.beam_size,
            "vad_filter": self.vad_filter,
            "timeout_seconds": self.timeout_seconds,
            "safe_final_mode": True,
            "model_loaded": self._model is not None,
            "load_duration_ms": self._load_duration_ms,
            "loaded_at": self._loaded_at,
            "last_error": self._last_error,
        }

    def preload_background(self) -> None:
        with self._lock:
            if self._preload_started or self._model is not None:
                return
            self._preload_started = True

        def worker() -> None:
            try:
                self.load_model()
                log_voice_debug(
                    "stt.preload_ok",
                    provider="faster_whisper",
                    model=self.model_name,
                    model_source=self.model_source(),
                    load_duration_ms=self._load_duration_ms,
                )
            except Exception as exc:
                self._last_error = str(exc)
                log_voice_debug("stt.preload_error", provider="faster_whisper", error=str(exc))

        threading.Thread(target=worker, name="aester-whisper-preload", daemon=True).start()

    def load_model(self):
        with self._lock:
            if self._model is not None:
                log_voice_debug(
                    "stt.model_reuse",
                    provider="faster_whisper",
                    model=self.model_name,
                    model_source=self.model_source(),
                    loaded=True,
                )
                return self._model
            if not self.is_installed():
                raise STTProviderError(
                    "faster-whisper missing",
                    "Voz nativa no configurada: falta faster-whisper.",
                )
            try:
                from faster_whisper import WhisperModel
                start = time.perf_counter()
                log_voice_debug(
                    "stt.model_load_start",
                    provider="faster_whisper",
                    model=self.model_name,
                    model_source=self.model_source(),
                    device=self.device,
                    compute_type=self.compute_type,
                )
                self._model = WhisperModel(
                    self.model_source(),
                    device=self.device,
                    compute_type=self.compute_type,
                )
                self._load_duration_ms = round((time.perf_counter() - start) * 1000)
                self._loaded_at = time.strftime("%Y-%m-%dT%H:%M:%S")
                log_voice_debug(
                    "stt.model_load_done",
                    provider="faster_whisper",
                    model=self.model_name,
                    model_source=self.model_source(),
                    load_duration_ms=self._load_duration_ms,
                )
                return self._model
            except Exception as exc:
                self._last_error = str(exc)
                log_voice_debug("stt.model_load_error", provider="faster_whisper", model=self.model_name, model_source=self.model_source(), error=str(exc))
                raise STTProviderError(
                    f"faster-whisper load failed: {exc}",
                    "No pude cargar el modelo faster-whisper local.",
                ) from exc

    def audio_metadata(self, audio_path: Path) -> dict:
        try:
            with wave.open(str(audio_path), "rb") as handle:
                frames = handle.getnframes()
                rate = handle.getframerate()
                channels = handle.getnchannels()
                sample_width = handle.getsampwidth()
                return {
                    "duration_seconds": round(frames / rate, 2) if rate else 0,
                    "sample_rate": rate,
                    "channels": channels,
                    "sample_width": sample_width,
                    "size_bytes": Path(audio_path).stat().st_size,
                }
        except Exception as exc:
            return {"metadata_error": str(exc)[:140]}

    def _transcribe_sync(self, audio_path: Path) -> str:
        model = self.load_model()
        metadata = self.audio_metadata(audio_path)
        log_voice_debug(
            "stt.transcribe_start",
            provider="faster_whisper",
            model=self.model_name,
            model_source=self.model_source(),
            model_loaded=self._model is not None,
            **metadata,
        )
        start = time.perf_counter()
        segments, info = model.transcribe(
            str(audio_path),
            language=self.language,
            beam_size=self.beam_size,
            vad_filter=self.vad_filter,
            condition_on_previous_text=False,
            initial_prompt=self.initial_prompt,
            temperature=0.0,
        )
        segment_rows = list(segments)
        text = " ".join(segment.text.strip() for segment in segment_rows if segment.text).strip()
        if not text:
            log_voice_debug("stt.transcribe_empty", provider="faster_whisper", model=self.model_name, **metadata)
            raise STTProviderError("empty transcript", "No pude reconocer una frase clara.")
        average_log_probability = (
            sum(float(getattr(segment, "avg_logprob", 0.0)) for segment in segment_rows) / len(segment_rows)
            if segment_rows else 0.0
        )
        self.last_transcription_metadata = {
            "provider": "faster_whisper",
            "confidence": round(max(0.0, min(1.0, math.exp(average_log_probability))), 4),
            "average_log_probability": round(average_log_probability, 4),
            "language": str(getattr(info, "language", self.language) or self.language),
            "language_probability": round(float(getattr(info, "language_probability", 0.0) or 0.0), 4),
            "temperature": 0.0,
        }
        log_voice_debug(
            "stt.transcribe_done",
            provider="faster_whisper",
            model=self.model_name,
            model_source=self.model_source(),
            elapsed_ms=round((time.perf_counter() - start) * 1000),
            text_preview=text[:120],
            **metadata,
        )
        return text

    def transcribe_file(self, audio_path: Path, *, partial: bool = False) -> str:
        executor = ThreadPoolExecutor(max_workers=1)
        future = executor.submit(self._transcribe_sync, Path(audio_path))
        try:
            return future.result(timeout=self.timeout_seconds)
        except TimeoutError as exc:
            future.cancel()
            log_voice_debug("stt.transcribe_timeout", provider="faster_whisper", timeout_seconds=self.timeout_seconds)
            raise STTProviderError(
                "faster-whisper timeout",
                "La transcripcion local tardo demasiado. Puedes intentar de nuevo.",
            ) from exc
        except STTProviderError:
            raise
        except Exception as exc:
            self._last_error = str(exc)
            log_voice_debug("stt.transcribe_error", provider="faster_whisper", error=str(exc))
            raise STTProviderError(
                f"faster-whisper transcription failed: {exc}",
                "No pude transcribir con faster-whisper.",
            ) from exc
        finally:
            executor.shutdown(wait=False, cancel_futures=True)

    def transcribe_bytes(self, wav_bytes: bytes) -> str:
        if not wav_bytes:
            raise STTProviderError("empty wav bytes", "No pude capturar audio del microfono.")
        temp_path = None
        try:
            handle = tempfile.NamedTemporaryFile(prefix="aester_voice_final_", suffix=".wav", delete=False)
            temp_path = Path(handle.name)
            handle.write(wav_bytes)
            handle.close()
            return self.transcribe_file(temp_path, partial=False)
        finally:
            if temp_path:
                try:
                    temp_path.unlink(missing_ok=True)
                except Exception:
                    pass

    def transcribe_chunk(self, wav_bytes: bytes) -> str:
        return ""


class VoskSTTProvider:
    def __init__(self, root: Path):
        self.root = Path(root)
        self.model_path = self._resolve_model_path()
        self._model = None
        self._last_error = ""
        self.last_transcription_metadata: dict = {}

    def _resolve_model_path(self) -> Path:
        raw = os.environ.get("AESTER_VOSK_MODEL_PATH", "").strip()
        if raw:
            return Path(raw).expanduser()
        return self.root / "desktop_app" / "models" / "vosk-es"

    def is_available(self) -> bool:
        return bool(importlib.util.find_spec("vosk") and self.model_path.exists())

    def get_status(self) -> dict:
        installed = importlib.util.find_spec("vosk") is not None
        if not installed:
            reason = "vosk_missing"
            message = "falta instalar vosk."
        elif not self.model_path.exists():
            reason = "model_missing"
            message = "falta modelo Vosk en espanol."
        else:
            reason = "ready"
            message = "Vosk fallback listo."
        return {
            "provider": "vosk",
            "installed": installed,
            "available": installed and self.model_path.exists(),
            "configured": installed and self.model_path.exists(),
            "reason": reason,
            "message": message,
            "model_path": str(self.model_path),
            "last_error": self._last_error,
        }

    def load_model(self):
        if self._model is not None:
            return self._model
        status = self.get_status()
        if not status["available"]:
            raise STTProviderError(status["reason"], f"Vosk fallback no disponible: {status['message']}")
        try:
            from vosk import Model
            self._model = Model(str(self.model_path))
            return self._model
        except Exception as exc:
            self._last_error = str(exc)
            raise STTProviderError(
                f"vosk model load failed: {exc}",
                "No pude cargar el modelo Vosk local.",
            ) from exc

    def transcribe_file(self, audio_path: Path, *, partial: bool = False) -> str:
        model = self.load_model()
        try:
            from vosk import KaldiRecognizer
            with wave.open(str(audio_path), "rb") as wf:
                if wf.getnchannels() != 1:
                    raise STTProviderError("audio must be mono", "El audio capturado no es mono.")
                recognizer = KaldiRecognizer(model, wf.getframerate())
                recognizer.SetWords(False)
                while True:
                    data = wf.readframes(4000)
                    if len(data) == 0:
                        break
                    recognizer.AcceptWaveform(data)
                final = json.loads(recognizer.FinalResult() or "{}")
                text = str(final.get("text", "")).strip()
                if not text and not partial:
                    raise STTProviderError("empty transcript", "No pude reconocer una frase clara.")
                if text:
                    self.last_transcription_metadata = {
                        "provider": "vosk",
                        "confidence": None,
                        "language": "es",
                        "language_probability": None,
                    }
                    log_voice_debug("stt.transcribe_done", provider="vosk", text_preview=text[:120])
                return text
        except STTProviderError:
            raise
        except Exception as exc:
            self._last_error = str(exc)
            raise STTProviderError(
                f"vosk transcription failed: {exc}",
                "No pude transcribir con Vosk.",
            ) from exc

    def transcribe_bytes(self, wav_bytes: bytes) -> str:
        if not wav_bytes:
            raise STTProviderError("empty wav bytes", "No pude capturar audio del microfono.")
        temp_path = None
        try:
            handle = tempfile.NamedTemporaryFile(prefix="aester_vosk_final_", suffix=".wav", delete=False)
            temp_path = Path(handle.name)
            handle.write(wav_bytes)
            handle.close()
            return self.transcribe_file(temp_path, partial=False)
        finally:
            if temp_path:
                try:
                    temp_path.unlink(missing_ok=True)
                except Exception:
                    pass

    def transcribe_chunk(self, wav_bytes: bytes) -> str:
        return ""


class STTProvider:
    def __init__(self, root: Path):
        self.root = Path(root)
        self.provider = os.environ.get("AESTER_STT_PROVIDER", "faster_whisper").strip().lower()
        self.faster_whisper = FasterWhisperSTTProvider()
        self.vosk = VoskSTTProvider(self.root)
        self._last_error = ""
        self.last_transcription_metadata: dict = {}

    def is_available(self) -> bool:
        return bool(self.get_status()["available"])

    def get_status(self) -> dict:
        fw_status = self.faster_whisper.get_status()
        vosk_status = self.vosk.get_status()
        if self.provider == "disabled":
            active = {
                "provider": "disabled",
                "available": False,
                "configured": True,
                "reason": "disabled",
                "message": "STT nativo desactivado.",
            }
        elif self.provider == "vosk":
            active = vosk_status
        elif self.provider == "faster_whisper":
            active = fw_status if fw_status["available"] else vosk_status
        else:
            active = {
                "provider": self.provider,
                "available": False,
                "configured": False,
                "reason": "unsupported_provider",
                "message": "Proveedor STT no soportado.",
            }
        return {
            **active,
            "active_provider": active.get("provider", self.provider),
            "requested_provider": self.provider,
            "faster_whisper": fw_status,
            "vosk_fallback": vosk_status,
            "fallback_available": bool(vosk_status["available"]),
            "last_error": self._last_error,
        }

    def _primary(self):
        if self.provider == "disabled":
            raise STTProviderError("stt disabled", "STT nativo desactivado.")
        if self.provider == "vosk":
            return self.vosk
        if self.provider == "faster_whisper" and self.faster_whisper.is_available():
            return self.faster_whisper
        if self.vosk.is_available():
            return self.vosk
        status = self.get_status()
        raise STTProviderError(status["reason"], status["message"])

    def transcribe(self, audio_path: Path) -> str:
        return self.transcribe_file(audio_path)

    def transcribe_file(self, audio_path: Path) -> str:
        provider = self._primary()
        try:
            log_voice_debug("stt.provider_selected", provider=provider.get_status().get("provider", "unknown"))
            text = provider.transcribe_file(audio_path, partial=False)
            self.last_transcription_metadata = dict(
                getattr(provider, "last_transcription_metadata", {}) or {}
            )
            return text
        except STTProviderError as exc:
            self._last_error = str(exc)
            if provider is self.faster_whisper and self.vosk.is_available():
                log_voice_debug("stt.fallback_to_vosk", reason=str(exc))
                text = self.vosk.transcribe_file(audio_path, partial=False)
                self.last_transcription_metadata = dict(self.vosk.last_transcription_metadata)
                return text
            raise

    def get_last_transcription_metadata(self) -> dict:
        return dict(self.last_transcription_metadata)

    def transcribe_bytes(self, wav_bytes: bytes) -> str:
        provider = self._primary()
        try:
            log_voice_debug("stt.provider_selected", provider=provider.get_status().get("provider", "unknown"))
            text = provider.transcribe_bytes(wav_bytes)
            self.last_transcription_metadata = dict(
                getattr(provider, "last_transcription_metadata", {}) or {}
            )
            return text
        except STTProviderError as exc:
            self._last_error = str(exc)
            if provider is self.faster_whisper and self.vosk.is_available():
                log_voice_debug("stt.fallback_to_vosk", reason=str(exc))
                text = self.vosk.transcribe_bytes(wav_bytes)
                self.last_transcription_metadata = dict(self.vosk.last_transcription_metadata)
                return text
            raise

    def transcribe_chunk(self, wav_bytes: bytes) -> str:
        return ""
