from __future__ import annotations

import importlib.util
import io
import json
import os
import re
import threading
import time
import unicodedata
import wave
from collections import deque
from pathlib import Path
from typing import Callable

from PySide6.QtCore import QObject, Signal

from desktop_app.voice.audio_capture import AudioCapture, AudioCaptureError
from desktop_app.voice.stt_provider import STTProvider, STTProviderError


OPENWAKEWORD_SAMPLE_RATE = 16000
OPENWAKEWORD_FRAME_SAMPLES = 1280
OPENWAKEWORD_VERIFICATION_POSTROLL_SECONDS = 1.4


def normalize_phrase(text: str) -> str:
    normalized = unicodedata.normalize("NFKD", str(text or ""))
    normalized = "".join(char for char in normalized if not unicodedata.combining(char))
    return re.sub(r"[^a-z0-9]+", " ", normalized.lower()).strip()


def contains_aester(text: str) -> bool:
    words = normalize_phrase(text).split()
    return any(word in {"aester", "aster", "ester", "hester"} for word in words)


def contains_verified_hotword(text: str) -> bool:
    """Lista deliberadamente estrecha para la confirmacion Faster Whisper."""
    words = normalize_phrase(text).split()
    return any(word in {"aester", "esther", "aster"} for word in words)


def contains_verified_activation(text: str, activation_phrase: str = "") -> bool:
    if not contains_verified_hotword(text):
        return False
    required = [
        word for word in normalize_phrase(activation_phrase).split()
        if len(word) > 2 and word not in {"aester", "esther", "aster", "ester", "hester"}
    ]
    words = set(normalize_phrase(text).split())
    return all(word in words for word in required)


class HotwordService(QObject):
    """Detector local limitado a Aester; nunca ejecuta STT libre en espera."""

    activated = Signal()
    status_changed = Signal(dict)

    def __init__(
        self,
        root: Path,
        logger=None,
        can_listen: Callable[[], bool] | None = None,
        audio_capture_factory: Callable | None = None,
        stt_factory: Callable | None = None,
    ) -> None:
        super().__init__()
        self.root = Path(root)
        self.logger = logger
        self.can_listen = can_listen or (lambda: True)
        self.hotword_mode = self._configured_hotword_mode()
        self.keyword_confidence = float(
            os.environ.get("AESTER_HOTWORD_VOSK_CONFIDENCE", "0.995") or "0.995"
        )
        self.debounce_seconds = float(os.environ.get("AESTER_HOTWORD_DEBOUNCE_SECONDS", "1.5") or "1.5")
        configured = os.environ.get("AESTER_HOTWORD_MODEL", "").strip()
        self.model_path = Path(configured) if configured else self.root / "presence" / "models" / "aester.onnx"
        self.melspec_model_path = self.model_path.parent / "melspectrogram.onnx"
        self.embedding_model_path = self.model_path.parent / "embedding_model.onnx"
        self.vosk_model_path = self.root / "desktop_app" / "models" / "vosk-es"
        self.threshold = self._configured_threshold()
        self.confirmation_frames = self._configured_confirmation_frames()
        self.activation_phrase = self._configured_activation_phrase()
        self.audio_capture = (audio_capture_factory or AudioCapture)()
        self.stt = (stt_factory or STTProvider)(self.root)
        self.fallback_reason = ""
        if self.hotword_mode == "disabled":
            self.provider = "disabled"
        elif self.hotword_mode == "whisper" and self._faster_whisper_ready():
            self.provider = "faster-whisper-local"
        elif self.hotword_mode == "experimental" and self._openwakeword_ready():
            self.provider = "openwakeword"
        elif (
            self.hotword_mode == "verified"
            and self._openwakeword_ready()
            and self._faster_whisper_ready()
        ):
            self.provider = "openwakeword"
        elif self.hotword_mode == "verified" and self._faster_whisper_ready():
            self.provider = "faster-whisper-local"
            self.fallback_reason = "verified_openwakeword_unavailable"
        else:
            self.provider = "unavailable"
        self.preferred_provider = "verified"
        self.fallback_provider = (
            "faster-whisper-local" if self._faster_whisper_ready() else "unavailable"
        )
        self.paused = True
        self._stop_event = threading.Event()
        self._capture_cancel_event = threading.Event()
        self._pause_changed = threading.Event()
        self._thread: threading.Thread | None = None
        self._last_detection_at = 0.0
        self.last_detection_score: float | None = None
        self.windows_observed = 0
        self.detections = 0
        self.false_positives = 0
        self.verification_attempts = 0
        self.verification_rejections = 0
        self.last_verification_confirmed: bool | None = None
        self._preroll_lock = threading.Lock()
        self._pending_command_preroll = b""

    def _configured_threshold(self) -> float:
        configured = os.environ.get("AESTER_HOTWORD_THRESHOLD", "").strip()
        if configured:
            return float(configured)
        runtime_config = self.root / "config" / "voice_pipeline.json"
        try:
            payload = json.loads(runtime_config.read_text(encoding="utf-8"))
            if payload.get("hotword_threshold") is not None:
                return float(payload["hotword_threshold"])
        except (OSError, TypeError, ValueError, json.JSONDecodeError):
            pass
        metadata_path = self.model_path.with_suffix(".training.json")
        try:
            metadata = json.loads(metadata_path.read_text(encoding="utf-8"))
            validation = metadata.get("validation") or metadata.get("synthetic_validation") or {}
            return float(validation.get("threshold", 0.55))
        except (OSError, TypeError, ValueError, json.JSONDecodeError):
            return 0.55

    def _configured_hotword_mode(self) -> str:
        mode = os.environ.get("AESTER_HOTWORD_MODE", "verified").strip().lower() or "verified"
        if mode not in {"verified", "whisper", "experimental", "disabled"}:
            if self.logger:
                self.logger.warning("hotword.invalid_mode=%s fallback=verified", mode)
            return "verified"
        return mode

    def _configured_confirmation_frames(self) -> int:
        configured = os.environ.get("AESTER_HOTWORD_CONFIRMATION_FRAMES", "").strip()
        if configured:
            return max(1, int(configured))
        runtime_config = self.root / "config" / "voice_pipeline.json"
        try:
            payload = json.loads(runtime_config.read_text(encoding="utf-8"))
            if payload.get("hotword_confirmation_frames") is not None:
                return max(1, int(payload["hotword_confirmation_frames"]))
        except (OSError, TypeError, ValueError, json.JSONDecodeError):
            pass
        metadata_path = self.model_path.with_suffix(".training.json")
        try:
            metadata = json.loads(metadata_path.read_text(encoding="utf-8"))
            validation = metadata.get("validation") or {}
            return max(1, int(validation.get("confirmation_frames", 2)))
        except (OSError, TypeError, ValueError, json.JSONDecodeError):
            return 2

    def _configured_activation_phrase(self) -> str:
        configured = os.environ.get("AESTER_HOTWORD_ACTIVATION_PHRASE")
        if configured is not None:
            return configured.strip()
        runtime_config = self.root / "config" / "voice_pipeline.json"
        try:
            payload = json.loads(runtime_config.read_text(encoding="utf-8"))
            return str(payload.get("activation_phrase") or "").strip()
        except (OSError, TypeError, ValueError, json.JSONDecodeError):
            return ""

    def _verified_transcript(self, text: str) -> bool:
        return contains_verified_activation(text, self.activation_phrase)

    def _openwakeword_ready(self) -> bool:
        return (
            self.model_path.is_file()
            and self.melspec_model_path.is_file()
            and self.embedding_model_path.is_file()
            and self.model_path.suffix.lower() in {".onnx", ".tflite"}
            and importlib.util.find_spec("openwakeword") is not None
        )

    def _faster_whisper_ready(self) -> bool:
        try:
            status = self.stt.get_status() if hasattr(self.stt, "get_status") else {}
            faster_whisper = status.get("faster_whisper") if isinstance(status, dict) else None
            if isinstance(faster_whisper, dict):
                return bool(faster_whisper.get("available"))
            return bool(self.stt.is_available())
        except Exception:
            return False

    def _vosk_ready(self) -> bool:
        return self.vosk_model_path.is_dir() and importlib.util.find_spec("vosk") is not None

    def status(self) -> dict:
        rate = self.detections / self.windows_observed if self.windows_observed else 0.0
        return {
            "provider": self.provider,
            "preferred_provider": self.preferred_provider,
            "hotword_mode": self.hotword_mode,
            "custom_model_role": "experimental",
            "verification_required": self.hotword_mode == "verified",
            "fallback_provider": self.fallback_provider,
            "fallback_reason": self.fallback_reason,
            "wake_word": "Aester",
            "activation_phrase": self.activation_phrase or "Aester",
            "custom_model_available": self.model_path.is_file(),
            "openwakeword_preprocessors_available": (
                self.melspec_model_path.is_file() and self.embedding_model_path.is_file()
            ),
            "faster_whisper_fallback_available": self._faster_whisper_ready(),
            "vosk_keyword_model_available": self.vosk_model_path.is_dir(),
            "paused": self.paused,
            "windows_observed": self.windows_observed,
            "detections": self.detections,
            "last_detection_score": self.last_detection_score,
            "false_positives": self.false_positives,
            "verification_attempts": self.verification_attempts,
            "verification_rejections": self.verification_rejections,
            "last_verification_confirmed": self.last_verification_confirmed,
            "keyword_confidence": self.keyword_confidence,
            "threshold": self.threshold,
            "confirmation_frames": self.confirmation_frames,
            "observed_detection_rate": round(rate, 6),
            "audio_local_only": True,
            "free_form_transcription": self.provider == "faster-whisper-local",
            "command_preroll_buffered": bool(self._pending_command_preroll),
        }

    def take_command_preroll(self) -> bytes:
        with self._preroll_lock:
            payload = self._pending_command_preroll
            self._pending_command_preroll = b""
        return payload

    @staticmethod
    def _frames_to_wav(frames: list[bytes]) -> bytes:
        if not frames:
            return b""
        output = io.BytesIO()
        with wave.open(output, "wb") as handle:
            handle.setnchannels(1)
            handle.setsampwidth(2)
            handle.setframerate(16000)
            handle.writeframes(b"".join(frames))
        return output.getvalue()

    def _activation_requires_postroll(self) -> bool:
        required = [
            word for word in normalize_phrase(self.activation_phrase).split()
            if len(word) > 2
            and word not in {"aester", "esther", "aster", "ester", "hester"}
        ]
        return self.hotword_mode == "verified" and bool(required)

    def _capture_openwakeword_verification_postroll(self, stream, frames: deque[bytes]) -> int:
        """Incluye el sufijo hablado en la ventana que Whisper debe confirmar."""
        if not self._activation_requires_postroll():
            return 0
        frame_count = max(
            1,
            round(
                OPENWAKEWORD_SAMPLE_RATE
                * OPENWAKEWORD_VERIFICATION_POSTROLL_SECONDS
                / OPENWAKEWORD_FRAME_SAMPLES
            ),
        )
        captured = 0
        for _ in range(frame_count):
            if self._stop_event.is_set() or self.paused or not self.can_listen():
                break
            frames.append(
                stream.read(OPENWAKEWORD_FRAME_SAMPLES, exception_on_overflow=False)
            )
            captured += 1
        return captured

    def start(self) -> bool:
        if self._thread and self._thread.is_alive():
            return True
        if self.provider == "disabled":
            if self.logger:
                self.logger.info("hotword.disabled manual_activation_only=true")
            return True
        if self.provider == "unavailable" or not self.audio_capture.is_available():
            if self.logger:
                self.logger.warning("hotword.unavailable status=%s", self.status())
            return False
        self._stop_event.clear()
        self._capture_cancel_event.clear()
        self._thread = threading.Thread(target=self._listen_loop, name="aester-hotword", daemon=True)
        self._thread.start()
        if self.logger:
            self.logger.info("hotword.started status=%s", self.status())
        return True

    def stop(self) -> None:
        self._stop_event.set()
        self._capture_cancel_event.set()
        self._pause_changed.set()
        if self._thread and self._thread.is_alive():
            self._thread.join(timeout=4.0)
        self._thread = None
        if self.logger:
            self.logger.info("hotword.stopped status=%s", self.status())

    def set_paused(self, value: bool) -> None:
        self.paused = bool(value)
        if self.paused:
            self._capture_cancel_event.set()
        else:
            self._capture_cancel_event.clear()
        self._pause_changed.set()
        self.status_changed.emit(self.status())

    def observe_transcript(self, transcript: str) -> bool:
        """Sólo para pruebas; el bucle real jamás llama este método."""
        self.windows_observed += 1
        detected = contains_aester(transcript)
        if detected:
            self.detections += 1
        self.status_changed.emit(self.status())
        return detected

    def _listen_loop(self) -> None:
        while not self._stop_event.is_set():
            if self.provider == "openwakeword":
                try:
                    self._openwakeword_loop()
                    return
                except Exception as exc:
                    if self._stop_event.is_set():
                        return
                    if self.logger:
                        self.logger.warning("hotword.openwakeword_error error=%s", str(exc)[:160])
                    if not self._activate_fallback(f"openwakeword_error:{type(exc).__name__}"):
                        return
                    continue
            if self.provider == "faster-whisper-local":
                self._local_stt_loop()
                return
            if self.provider == "vosk-keyword":
                self._vosk_keyword_loop()
                return
            return

    def _activate_fallback(self, reason: str) -> bool:
        self.fallback_reason = reason
        if self.hotword_mode == "verified" and self._faster_whisper_ready():
            self.provider = "faster-whisper-local"
        else:
            self.provider = "unavailable"
        if self.logger:
            self.logger.warning(
                "hotword.fallback provider=%s reason=%s", self.provider, self.fallback_reason
            )
        self.status_changed.emit(self.status())
        return self.provider != "unavailable"

    def _local_stt_loop(self) -> None:
        while not self._stop_event.is_set():
            if not self._wait_until_allowed():
                return
            try:
                wav_bytes = self.audio_capture.capture_to_wav_bytes(
                    max_seconds=2.6,
                    silence_timeout_ms=650,
                    cancel_event=self._capture_cancel_event,
                )
                if (
                    self._stop_event.is_set()
                    or self.paused
                    or not self.can_listen()
                    or self._capture_cancel_event.is_set()
                ):
                    continue
                transcript = self._transcribe_with_faster_whisper(wav_bytes)
                if self.paused or not self.can_listen():
                    continue
                self.windows_observed += 1
                if self._verified_transcript(transcript):
                    self._emit_detection()
                else:
                    self.status_changed.emit(self.status())
            except AudioCaptureError as exc:
                if self._stop_event.is_set():
                    return
                if "cancel" not in str(exc).lower() and self.logger:
                    self.logger.warning("hotword.capture_error error=%s", str(exc)[:160])
                self._stop_event.wait(0.25)
            except STTProviderError as exc:
                if self.logger:
                    self.logger.warning("hotword.faster_whisper_error error=%s", str(exc)[:160])
                self._stop_event.wait(1.0)
            except Exception as exc:
                if self.logger:
                    self.logger.exception("hotword.local_stt_error error=%s", str(exc)[:160])
                self._stop_event.wait(1.0)

    def _wait_until_allowed(self) -> bool:
        while not self._stop_event.is_set():
            if not self.paused and self.can_listen():
                self._capture_cancel_event.clear()
                return True
            self._pause_changed.clear()
            self._pause_changed.wait(0.2)
        return False

    def _transcribe_with_faster_whisper(self, wav_bytes: bytes) -> str:
        faster_whisper = getattr(self.stt, "faster_whisper", None)
        if faster_whisper is not None:
            if not faster_whisper.is_available():
                raise STTProviderError("faster-whisper unavailable")
            return faster_whisper.transcribe_bytes(wav_bytes)
        # Los proveedores inyectados por pruebas representan Faster Whisper.
        return self.stt.transcribe_bytes(wav_bytes)

    def _handle_openwakeword_candidate(
        self,
        wav_bytes: bytes,
        score: float,
        command_preroll: bytes | None = None,
    ) -> bool:
        """OpenWakeWord propone; solo verified+Whisper puede despertar Aester."""
        effective_preroll = wav_bytes if command_preroll is None else command_preroll
        if self.hotword_mode == "experimental":
            self._emit_detection(score, effective_preroll)
            return True
        if self.hotword_mode != "verified":
            return False

        self.verification_attempts += 1
        confirmed = False
        try:
            if self.paused or not self.can_listen() or self._capture_cancel_event.is_set():
                return False
            transcript = self._transcribe_with_faster_whisper(wav_bytes)
            if self.paused or not self.can_listen() or self._capture_cancel_event.is_set():
                return False
            confirmed = self._verified_transcript(transcript)
            if self.logger:
                self.logger.info(
                    "hotword.verification_result confirmed=%s score=%s audio_bytes=%s transcript_chars=%s",
                    confirmed,
                    round(float(score), 4),
                    len(wav_bytes),
                    len(transcript),
                )
            if confirmed:
                self._emit_detection(score, effective_preroll)
                return True
            return False
        except (STTProviderError, AudioCaptureError) as exc:
            if self.logger:
                self.logger.warning("hotword.verification_error error=%s", str(exc)[:160])
            return False
        except Exception as exc:
            if self.logger:
                self.logger.warning("hotword.verification_error error=%s", str(exc)[:160])
            return False
        finally:
            self.last_verification_confirmed = confirmed
            if not confirmed:
                self.verification_rejections += 1
                self.false_positives += 1
            self.status_changed.emit(self.status())

    def _emit_detection(self, score: float | None = None, command_preroll: bytes = b"") -> None:
        now = time.monotonic()
        if now - self._last_detection_at < self.debounce_seconds:
            return
        self._last_detection_at = now
        self.last_detection_score = None if score is None else float(score)
        with self._preroll_lock:
            self._pending_command_preroll = bytes(command_preroll or b"")
        self.detections += 1
        if self.logger:
            self.logger.info(
                "hotword.detected provider=%s score=%s detections=%s windows=%s",
                self.provider, None if score is None else round(score, 4), self.detections, self.windows_observed,
            )
        self.status_changed.emit(self.status())
        self.activated.emit()

    def _vosk_keyword_loop(self) -> None:
        import pyaudio
        from vosk import KaldiRecognizer, Model, SetLogLevel

        SetLogLevel(-1)
        model = Model(str(self.vosk_model_path))
        # El modelo español contiene "ester" y normaliza Aester a esa forma.
        # Las otras grafías no existen en su vocabulario y sólo ensanchan el FST.
        grammar = json.dumps(["ester", "[unk]"])
        while not self._stop_event.is_set():
            if not self._wait_until_allowed():
                break
            audio = pyaudio.PyAudio()
            stream = None
            recognizer = KaldiRecognizer(model, 16000, grammar)
            recognizer.SetWords(True)
            segment_frames: deque[bytes] = deque(maxlen=24)
            try:
                stream = audio.open(
                    format=pyaudio.paInt16, channels=1, rate=16000, input=True, frames_per_buffer=4000
                )
                while not self._stop_event.is_set() and not self.paused and self.can_listen():
                    frame = stream.read(4000, exception_on_overflow=False)
                    segment_frames.append(frame)
                    self.windows_observed += 1
                    # Nunca se aceptan parciales: en una gramática pequeña son
                    # demasiado proclives a convertir habla ambiente en "ester".
                    if not recognizer.AcceptWaveform(frame):
                        continue
                    try:
                        parsed = json.loads(recognizer.Result())
                    except json.JSONDecodeError:
                        parsed = {}
                    if self._vosk_final_is_wakeword(parsed):
                        self._emit_detection(
                            float(parsed["result"][0]["conf"]),
                            self._frames_to_wav(list(segment_frames)),
                        )
                        break
                    if "ester" in str(parsed.get("text") or "").split():
                        self.false_positives += 1
                    segment_frames.clear()
            except Exception as exc:
                if self.logger:
                    self.logger.warning("hotword.vosk_error error=%s", str(exc)[:160])
                self._stop_event.wait(1.0)
            finally:
                if stream is not None:
                    try:
                        stream.stop_stream()
                        stream.close()
                    except Exception:
                        pass
                audio.terminate()

    def _vosk_final_is_wakeword(self, parsed: dict) -> bool:
        words = parsed.get("result") if isinstance(parsed, dict) else None
        if str(parsed.get("text") or "").strip() != "ester" or not isinstance(words, list):
            return False
        if len(words) != 1 or not isinstance(words[0], dict):
            return False
        word = words[0]
        confidence = float(word.get("conf") or 0.0)
        duration = float(word.get("end") or 0.0) - float(word.get("start") or 0.0)
        return (
            str(word.get("word") or "") == "ester"
            and confidence >= self.keyword_confidence
            and 0.25 <= duration <= 0.85
        )

    def _openwakeword_loop(self) -> None:
        import numpy as np
        import pyaudio
        from openwakeword.model import Model

        framework = "onnx" if self.model_path.suffix.lower() == ".onnx" else "tflite"
        model = Model(
            wakeword_models=[str(self.model_path)],
            inference_framework=framework,
            melspec_model_path=str(self.melspec_model_path),
            embedding_model_path=str(self.embedding_model_path),
        )
        while not self._stop_event.is_set():
            if not self._wait_until_allowed():
                return
            # Cada sesión posterior a pausa/TTS empieza sin audio residual de la
            # frase anterior; evita reactivaciones al volver a IDLE_HOTWORD.
            model.reset()
            audio = pyaudio.PyAudio()
            stream = None
            segment_frames: deque[bytes] = deque(maxlen=24)
            try:
                stream = audio.open(
                    format=pyaudio.paInt16,
                    channels=1,
                    rate=OPENWAKEWORD_SAMPLE_RATE,
                    input=True,
                    frames_per_buffer=OPENWAKEWORD_FRAME_SAMPLES,
                )
                warmup_frames = 20
                consecutive_frames = 0
                while not self._stop_event.is_set() and not self.paused and self.can_listen():
                    frame = stream.read(
                        OPENWAKEWORD_FRAME_SAMPLES, exception_on_overflow=False
                    )
                    segment_frames.append(frame)
                    prediction = model.predict(np.frombuffer(frame, dtype=np.int16))
                    score = max((float(value) for value in prediction.values()), default=0.0)
                    self.windows_observed += 1
                    if warmup_frames > 0:
                        warmup_frames -= 1
                        continue
                    if score >= self.threshold:
                        consecutive_frames += 1
                    else:
                        consecutive_frames = 0
                    if consecutive_frames >= self.confirmation_frames:
                        # El modelo custom detecta "Aester". La confirmacion
                        # exige la frase completa (por ejemplo "te necesito"),
                        # que ocurre despues del punto de deteccion. Conserva el
                        # preroll original para el comando y desplaza solo la
                        # ventana que Faster Whisper debe verificar.
                        command_preroll = self._frames_to_wav(list(segment_frames))
                        self._capture_openwakeword_verification_postroll(
                            stream, segment_frames
                        )
                        candidate_wav = self._frames_to_wav(list(segment_frames))
                        accepted = self._handle_openwakeword_candidate(
                            candidate_wav,
                            score,
                            command_preroll=command_preroll,
                        )
                        candidate_wav = b""
                        command_preroll = b""
                        if accepted:
                            break
                        # El estado externo nunca salió de IDLE_HOTWORD. Limpia el
                        # candidato rechazado para no reintentar el mismo audio.
                        model.reset()
                        segment_frames.clear()
                        consecutive_frames = 0
                        warmup_frames = 20
            finally:
                if stream is not None:
                    try:
                        stream.stop_stream()
                        stream.close()
                    except Exception:
                        pass
                audio.terminate()
