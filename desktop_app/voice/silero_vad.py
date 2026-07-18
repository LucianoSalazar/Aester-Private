from __future__ import annotations

from collections import deque
from dataclasses import dataclass
import importlib.util
import os


@dataclass(frozen=True)
class VADDecision:
    probability: float
    is_speech: bool
    speech_started: bool
    speech_ended: bool


class SileroVoiceActivityDetector:
    """Streaming state machine backed by faster-whisper's bundled Silero ONNX."""

    def __init__(self, sample_rate: int = 16000, silence_timeout_ms: int = 850):
        self.sample_rate = sample_rate
        self.threshold = float(os.environ.get("AESTER_SILERO_VAD_THRESHOLD", "0.5") or "0.5")
        self.negative_threshold = float(os.environ.get("AESTER_SILERO_VAD_NEG_THRESHOLD", "0.35") or "0.35")
        self.min_start_frames = max(1, int(os.environ.get("AESTER_SILERO_VAD_START_FRAMES", "2") or "2"))
        self.silence_timeout_ms = max(100, int(silence_timeout_ms))
        self.window_samples = 512
        self.context_windows = 16
        self._samples: deque[float] = deque(maxlen=self.window_samples * self.context_windows)
        self._model = None
        self.reset()

    @staticmethod
    def is_available() -> bool:
        return importlib.util.find_spec("faster_whisper.vad") is not None and importlib.util.find_spec("numpy") is not None

    def reset(self) -> None:
        self._samples.clear()
        self._active = False
        self._positive_frames = 0
        self._silence_samples = 0

    def _ensure_model(self):
        if self._model is None:
            from faster_whisper.vad import get_vad_model
            self._model = get_vad_model()
        return self._model

    def process_pcm16(self, pcm: bytes) -> VADDecision:
        import numpy as np

        if not pcm:
            return VADDecision(0.0, self._active, False, False)
        samples = np.frombuffer(pcm, dtype=np.int16).astype(np.float32) / 32768.0
        self._samples.extend(samples.tolist())
        buffered = np.asarray(self._samples, dtype=np.float32)
        usable = (buffered.size // self.window_samples) * self.window_samples
        if usable < self.window_samples:
            return VADDecision(0.0, self._active, False, False)
        probabilities = self._ensure_model()(buffered[-usable:])
        probability = float(probabilities.reshape(-1)[-1])
        started = False
        ended = False

        if probability >= self.threshold:
            self._positive_frames += 1
            self._silence_samples = 0
            if not self._active and self._positive_frames >= self.min_start_frames:
                self._active = True
                started = True
        elif probability < self.negative_threshold:
            self._positive_frames = 0
            if self._active:
                self._silence_samples += samples.size
                if self._silence_samples * 1000 / self.sample_rate >= self.silence_timeout_ms:
                    self._active = False
                    self._silence_samples = 0
                    ended = True

        return VADDecision(probability, self._active, started, ended)
