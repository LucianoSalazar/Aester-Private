from __future__ import annotations

import asyncio
import importlib.util
import json
import os
import queue
import re
import subprocess
import tempfile
import threading
import uuid
from pathlib import Path
from threading import Lock


class _KokoroWorker:
    def __init__(self, python: Path, script: Path, root: Path):
        self.python = python
        self.script = script
        self.root = root
        self.process: subprocess.Popen | None = None
        self.ready = threading.Event()
        self.messages: queue.Queue[dict] = queue.Queue()
        self.lock = Lock()
        self._start()

    def _start(self) -> None:
        if self.process and self.process.poll() is None:
            return
        env = {**os.environ, "HF_HUB_OFFLINE": "1", "TRANSFORMERS_OFFLINE": "1"}
        self.process = subprocess.Popen(
            [str(self.python), str(self.script)],
            cwd=str(self.root),
            env=env,
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            text=True,
            encoding="utf-8",
            bufsize=1,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        self.ready.clear()
        threading.Thread(target=self._read, name="aester-kokoro-reader", daemon=True).start()

    def _read(self) -> None:
        process = self.process
        if not process or not process.stdout:
            return
        for line in process.stdout:
            try:
                message = json.loads(line)
            except json.JSONDecodeError:
                continue
            if message.get("type") == "ready":
                self.ready.set()
            else:
                self.messages.put(message)

    def synthesize(self, text: str, output: Path, voice: str, speed: float, timeout: float = 45.0) -> dict:
        with self.lock:
            self._start()
            if not self.ready.wait(timeout=timeout):
                raise RuntimeError("kokoro worker preload timeout")
            request_id = str(uuid.uuid4())
            if not self.process or not self.process.stdin:
                raise RuntimeError("kokoro worker unavailable")
            self.process.stdin.write(json.dumps({"id": request_id, "text": text, "output": str(output), "voice": voice, "speed": speed}, ensure_ascii=False) + "\n")
            self.process.stdin.flush()
            deadline = __import__("time").monotonic() + timeout
            while True:
                remaining = deadline - __import__("time").monotonic()
                if remaining <= 0:
                    raise RuntimeError("kokoro synthesis timeout")
                try:
                    message = self.messages.get(timeout=remaining)
                except queue.Empty as exc:
                    raise RuntimeError("kokoro synthesis timeout") from exc
                if message.get("id") != request_id:
                    continue
                if not message.get("ok"):
                    raise RuntimeError(message.get("error") or "kokoro synthesis failed")
                return message


class TTSProviderError(RuntimeError):
    def __init__(self, message: str, public_message: str | None = None):
        super().__init__(message)
        self.public_message = public_message or message


class TTSProvider:
    EDGE_PROVIDERS = {"edge", "edge_tts", "microsoft_edge"}
    KOKORO_PROVIDERS = {"kokoro", "kokoro_tts"}

    def __init__(self):
        self.provider = os.environ.get(
            "AESTER_TTS_PROVIDER",
            "kokoro",
        ).strip().lower()

        self.voice = os.environ.get(
            "AESTER_EDGE_TTS_VOICE",
            "es-UY-MateoNeural",
        ).strip()

        self.base_rate = os.environ.get(
            "AESTER_EDGE_TTS_RATE",
            "-5%",
        ).strip()

        self.pitch = os.environ.get(
            "AESTER_EDGE_TTS_PITCH",
            "-2Hz",
        ).strip()
        self.root = Path(__file__).resolve().parents[2]
        self.kokoro_voice = os.environ.get("AESTER_KOKORO_VOICE", "em_alex").strip() or "em_alex"
        self.kokoro_python = Path(os.environ.get("AESTER_KOKORO_PYTHON", str(self.root / "tmp" / "hotword_training" / "kokoro_env" / "Scripts" / "python.exe")))
        self.kokoro_script = self.root / "scripts" / "kokoro_worker.py"
        self._kokoro_worker = _KokoroWorker(self.kokoro_python, self.kokoro_script, self.root) if self.provider in self.KOKORO_PROVIDERS and self._kokoro_available() else None
        self.last_fallback = ""

        self.max_chars = int(
            os.environ.get("AESTER_TTS_MAX_CHARS", "700") or "700"
        )

        self._lock = Lock()
        self._engine = None
        self._playback_process: subprocess.Popen | None = None

        self.volume = 1.0
        self.rate_multiplier = 1.0

    def configure(
        self,
        *,
        volume: float | None = None,
        rate: float | None = None,
    ) -> None:
        if volume is not None:
            self.volume = max(0.0, min(1.0, float(volume)))

        if rate is not None:
            self.rate_multiplier = max(0.6, min(1.5, float(rate)))

    def is_available(self) -> bool:
        if self.provider in self.KOKORO_PROVIDERS:
            return self._kokoro_available() or self._edge_available() or self._pyttsx3_available()
        if self.provider in self.EDGE_PROVIDERS:
            return self._edge_available()

        return self._pyttsx3_available()

    def _kokoro_available(self) -> bool:
        cache = Path.home() / ".cache" / "huggingface" / "hub" / "models--hexgrad--Kokoro-82M"
        return self.kokoro_python.is_file() and self.kokoro_script.is_file() and cache.is_dir()

    @staticmethod
    def _edge_available() -> bool:
        return os.name == "nt" and importlib.util.find_spec("edge_tts") is not None

    @staticmethod
    def _pyttsx3_available() -> bool:
        return importlib.util.find_spec("pyttsx3") is not None

    def get_status(self) -> dict:
        if not self.is_available():
            return {
                "provider": self.provider,
                "available": False,
                "reason": "tts_dependency_missing",
                "message": "El motor de voz configurado no está disponible.",
                "voice": self.voice,
            }

        local = self.provider not in self.EDGE_PROVIDERS
        primary_available = self._kokoro_available() if self.provider in self.KOKORO_PROVIDERS else True
        return {
            "provider": self.provider,
            "active_provider": self.provider if primary_available else ("edge_tts" if self._edge_available() else "pyttsx3"),
            "available": True,
            "reason": "ready" if primary_available else "fallback_ready",
            "message": "Kokoro local listo." if self.provider in self.KOKORO_PROVIDERS and primary_available else ("TTS local de Windows listo." if local else "Microsoft Edge TTS listo."),
            "voice": self.kokoro_voice if self.provider in self.KOKORO_PROVIDERS else self.voice,
            "primary_available": primary_available,
            "fallbacks": {"edge_tts": self._edge_available(), "pyttsx3": self._pyttsx3_available()},
            "last_fallback": self.last_fallback,
            "rate": self._effective_rate(),
            "pitch": self.pitch,
            "max_chars": self.max_chars,
        }

    def clean_text(self, text: str) -> str:
        clean = str(text or "")

        clean = re.sub(
            r"```[\s\S]*?```",
            " ",
            clean,
        )
        clean = re.sub(r"`([^`]+)`", r"\1", clean)
        clean = re.sub(r"https?://\S+", " enlace ", clean)

        # Elimina marcas visuales que suenan mal al leerse.
        clean = re.sub(r"[*_#>|~]", " ", clean)
        clean = re.sub(r"\s+", " ", clean).strip()

        return clean[: self.max_chars]

    def _effective_rate(self) -> str:
        match = re.fullmatch(r"([+-]?\d+)%", self.base_rate)
        base = int(match.group(1)) if match else -5

        adjustment = round((self.rate_multiplier - 1.0) * 100)
        effective = max(-50, min(100, base + adjustment))

        return f"{effective:+d}%"

    def _effective_volume(self) -> str:
        return f"{max(-100, min(0, round((self.volume - 1.0) * 100))):+d}%"

    async def _generate_edge_audio(self, text: str, output_path: Path) -> None:
        import edge_tts
        await edge_tts.Communicate(
            text=text,
            voice=self.voice,
            rate=self._effective_rate(),
            pitch=self.pitch,
            volume=self._effective_volume(),
        ).save(str(output_path))

    def _play_mp3(self, audio_path: Path) -> None:
        uri = audio_path.resolve().as_uri().replace("'", "''")
        script = f"""
Add-Type -AssemblyName PresentationCore
$player = New-Object System.Windows.Media.MediaPlayer
$player.Open([Uri]'{uri}')
$player.Volume = {self.volume}
$player.Play()
$attempts = 0
while (-not $player.NaturalDuration.HasTimeSpan -and $attempts -lt 100) {{ Start-Sleep -Milliseconds 100; $attempts++ }}
if ($player.NaturalDuration.HasTimeSpan) {{
  Start-Sleep -Milliseconds ([int]$player.NaturalDuration.TimeSpan.TotalMilliseconds + 250)
}} else {{ Start-Sleep -Seconds 10 }}
$player.Close()
"""
        process = subprocess.Popen(
            ["powershell.exe", "-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-ExecutionPolicy", "Bypass", "-Command", script],
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        with self._lock:
            self._playback_process = process
        try:
            process.wait(timeout=120)
            if process.returncode != 0:
                raise TTSProviderError("MediaPlayer playback failed", "No pude reproducir la voz de Aester.")
        finally:
            with self._lock:
                if self._playback_process is process:
                    self._playback_process = None

    def _play_wav(self, audio_path: Path) -> None:
        self._play_mp3(audio_path)

    def speak(self, text: str) -> bool:
        clean = self.clean_text(text)

        if not clean:
            return False

        if not self.is_available():
            raise TTSProviderError(
                "TTS provider unavailable",
                "No pude iniciar la voz de Aester.",
            )

        if self.provider in self.KOKORO_PROVIDERS:
            temporary_file = tempfile.NamedTemporaryFile(suffix=".wav", delete=False)
            audio_path = Path(temporary_file.name)
            temporary_file.close()
            try:
                if self._kokoro_worker is None:
                    raise RuntimeError("kokoro worker unavailable")
                self._kokoro_worker.synthesize(clean, audio_path, self.kokoro_voice, self.rate_multiplier)
                if not audio_path.exists() or audio_path.stat().st_size < 1000:
                    raise RuntimeError("empty kokoro audio")
                self._play_wav(audio_path)
                self.last_fallback = ""
                return True
            except Exception as primary_error:
                fallback = "edge_tts" if self._edge_available() else "pyttsx3" if self._pyttsx3_available() else ""
                if not fallback:
                    raise TTSProviderError(f"Kokoro failed: {primary_error}", "No pude generar la voz de Aester.") from primary_error
                self.last_fallback = fallback
                original = self.provider
                self.provider = fallback
                try:
                    return self.speak(clean)
                finally:
                    self.provider = original
            finally:
                audio_path.unlink(missing_ok=True)

        if self.provider in self.EDGE_PROVIDERS:
            temporary_file = tempfile.NamedTemporaryFile(suffix=".mp3", delete=False)
            audio_path = Path(temporary_file.name)
            temporary_file.close()
            try:
                asyncio.run(self._generate_edge_audio(clean, audio_path))
                if not audio_path.exists() or audio_path.stat().st_size < 1000:
                    raise TTSProviderError("empty edge audio", "No pude generar la voz de Aester.")
                self._play_mp3(audio_path)
                return True
            except TTSProviderError:
                raise
            except Exception as exc:
                raise TTSProviderError(
                    f"Edge TTS failed: {exc}",
                    "No pude generar la voz de Aester, pero el texto sigue disponible.",
                ) from exc
            finally:
                audio_path.unlink(missing_ok=True)

        if os.name == "nt":
            temporary_file = tempfile.NamedTemporaryFile(suffix=".wav", delete=False)
            audio_path = Path(temporary_file.name)
            temporary_file.close()
            safe_text = clean.replace("'", "''")
            safe_path = str(audio_path).replace("'", "''")
            sapi_rate = max(-10, min(10, round((self.rate_multiplier - 1.0) * 10)))
            sapi_volume = max(0, min(100, round(self.volume * 100)))
            script = (
                "Add-Type -AssemblyName System.Speech; "
                "$s=New-Object System.Speech.Synthesis.SpeechSynthesizer; "
                f"$s.Rate={sapi_rate}; $s.Volume={sapi_volume}; "
                f"$s.SetOutputToWaveFile('{safe_path}'); $s.Speak('{safe_text}'); $s.Dispose()"
            )
            try:
                result = subprocess.run(
                    [
                        "powershell.exe", "-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden",
                        "-ExecutionPolicy", "Bypass", "-Command", script,
                    ],
                    creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                    timeout=30,
                )
                if result.returncode != 0 or not audio_path.exists() or audio_path.stat().st_size < 1000:
                    raise TTSProviderError("SAPI synthesis failed", "No pude generar la voz local de Aester.")
                self._play_wav(audio_path)
                return True
            finally:
                audio_path.unlink(missing_ok=True)

        import pyttsx3

        engine = None

        try:
            engine = pyttsx3.init()

            with self._lock:
                self._engine = engine

            engine.setProperty(
                "rate",
                int(180 * self.rate_multiplier),
            )
            engine.setProperty("volume", self.volume)
            engine.say(clean)
            engine.runAndWait()

            return True

        except Exception as exc:
            raise TTSProviderError(
                f"TTS failed: {exc}",
                "No pude hablar la respuesta, pero el texto sigue disponible.",
            ) from exc

        finally:
            with self._lock:
                current_engine = self._engine
                self._engine = None

            if current_engine is not None:
                try:
                    current_engine.stop()
                except Exception:
                    pass

    def stop(self) -> None:
        with self._lock:
            playback_process = self._playback_process
            engine = self._engine

        if playback_process is not None:
            try:
                playback_process.terminate()
            except Exception:
                pass

        if engine is not None:
            try:
                engine.stop()
            except Exception:
                pass
