from __future__ import annotations

import hashlib
import json
import threading
import time
import wave
from datetime import datetime, timezone
from pathlib import Path

import pyaudio
from PySide6.QtCore import QObject, Qt, QTimer, Signal
from PySide6.QtWidgets import QApplication, QLabel, QMessageBox, QPushButton, QVBoxLayout, QWidget

from hotword_record_real_samples import CONDITIONS, RATE, input_device_index, record, signal_levels


ROOT = Path(__file__).resolve().parents[1]
OUTPUT_DIR = ROOT / "tmp" / "hotword_training" / "raw_real"
MANIFEST_PATH = OUTPUT_DIR.parent / "raw_real_manifest.json"
TARGET = 40


class RecorderSignals(QObject):
    captured = Signal(bytes, int, int)
    failed = Signal(str)


class RecorderWindow(QWidget):
    def __init__(self) -> None:
        super().__init__()
        OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
        existing = list(OUTPUT_DIR.glob("aester_real_*.wav"))
        if existing:
            raise RuntimeError(f"Ya existen {len(existing)} WAV en {OUTPUT_DIR}")
        audio = pyaudio.PyAudio()
        try:
            self.device_index = input_device_index(audio)
            info = audio.get_device_info_by_index(self.device_index) if self.device_index is not None else {}
            self.device_name = str(info.get("name") or "predeterminado")
        finally:
            audio.terminate()
        self.records: list[dict] = []
        self.signals = RecorderSignals()
        self.signals.captured.connect(self._captured)
        self.signals.failed.connect(self._failed)
        self.setWindowTitle("Aester · captura local autorizada")
        self.setWindowFlag(Qt.WindowType.WindowStaysOnTopHint, True)
        self.setMinimumSize(620, 330)

        self.title = QLabel('40 muestras locales diciendo “Aester”')
        self.title.setStyleSheet("font-size: 22px; font-weight: 600;")
        self.progress = QLabel()
        self.progress.setStyleSheet("font-size: 18px;")
        self.condition = QLabel()
        self.condition.setWordWrap(True)
        self.condition.setStyleSheet("font-size: 20px; color: #0a6;")
        self.status = QLabel(f"Micrófono: {self.device_name}")
        self.status.setWordWrap(True)
        self.record_button = QPushButton("Grabar muestra")
        self.record_button.setMinimumHeight(58)
        self.record_button.setStyleSheet("font-size: 20px;")
        self.record_button.clicked.connect(self._countdown)
        self.cancel_button = QPushButton("Cancelar")
        self.cancel_button.clicked.connect(self.close)

        layout = QVBoxLayout(self)
        for widget in (self.title, self.progress, self.condition, self.status, self.record_button, self.cancel_button):
            layout.addWidget(widget)
        self._refresh()

    def _refresh(self) -> None:
        index = len(self.records) + 1
        self.progress.setText(f"Muestra {index} de {TARGET}")
        self.condition.setText(f"Condición sugerida: {CONDITIONS[(index - 1) % len(CONDITIONS)]}")

    def _countdown(self) -> None:
        self.record_button.setEnabled(False)
        self.cancel_button.setEnabled(False)
        self.status.setText('Prepárate… di sólo “Aester” cuando aparezca GRABANDO')
        QTimer.singleShot(1000, self._start_capture)

    def _start_capture(self) -> None:
        self.status.setText('GRABANDO durante 2 s — di “Aester” ahora')

        def worker() -> None:
            audio = pyaudio.PyAudio()
            try:
                pcm = record(audio, self.device_index)
                rms, peak = signal_levels(pcm)
                self.signals.captured.emit(pcm, rms, peak)
            except Exception as exc:
                self.signals.failed.emit(str(exc))
            finally:
                audio.terminate()

        threading.Thread(target=worker, name="aester-training-capture", daemon=True).start()

    def _captured(self, pcm: bytes, rms: int, peak: int) -> None:
        if rms < 120 or peak < 500:
            self.status.setText(f"Toma demasiado silenciosa (RMS {rms}, pico {peak}). Repítela.")
            self.record_button.setEnabled(True)
            self.cancel_button.setEnabled(True)
            return
        index = len(self.records) + 1
        path = OUTPUT_DIR / f"aester_real_{index:03d}.wav"
        with wave.open(str(path), "wb") as handle:
            handle.setnchannels(1)
            handle.setsampwidth(2)
            handle.setframerate(RATE)
            handle.writeframes(pcm)
        self.records.append(
            {
                "sample": index,
                "file": path.name,
                "condition": CONDITIONS[(index - 1) % len(CONDITIONS)],
                "duration_seconds": 2.0,
                "sample_rate_hz": RATE,
                "rms": rms,
                "peak": peak,
                "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
            }
        )
        self._write_manifest(complete=len(self.records) == TARGET)
        if len(self.records) == TARGET:
            self.progress.setText(f"Completadas {TARGET}/{TARGET}")
            self.condition.setText("Captura completa")
            self.status.setText("WAV locales listos para extraer características; se borrarán tras verificarlas.")
            self.record_button.hide()
            self.cancel_button.setText("Cerrar")
            self.cancel_button.setEnabled(True)
            QTimer.singleShot(2500, self.close)
            return
        self.status.setText(f"Toma {index} guardada · RMS {rms} · pico {peak}")
        self._refresh()
        self.record_button.setEnabled(True)
        self.cancel_button.setEnabled(True)

    def _failed(self, error: str) -> None:
        self.status.setText(f"Error de captura: {error}")
        self.record_button.setEnabled(True)
        self.cancel_button.setEnabled(True)

    def _write_manifest(self, complete: bool) -> None:
        manifest = {
            "consent": "explicit_local_recording_authorized_in_codex_task",
            "captured_at_utc": datetime.now(timezone.utc).isoformat(),
            "wake_word": "Aester",
            "sample_count": len(self.records),
            "target_sample_count": TARGET,
            "complete": complete,
            "audio_local_only": True,
            "raw_retention": "delete_after_verified_feature_extraction",
            "device_index": self.device_index,
            "device_name": self.device_name,
            "samples": self.records,
        }
        MANIFEST_PATH.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    def closeEvent(self, event) -> None:  # noqa: N802 - Qt API
        if len(self.records) not in {0, TARGET}:
            answer = QMessageBox.question(
                self,
                "Cancelar captura",
                f"Hay {len(self.records)}/{TARGET} tomas. ¿Cancelar y conservarlas temporalmente?",
            )
            if answer != QMessageBox.StandardButton.Yes:
                event.ignore()
                return
        event.accept()


def main() -> int:
    app = QApplication([])
    try:
        window = RecorderWindow()
    except Exception as exc:
        QMessageBox.critical(None, "Captura Aester", str(exc))
        return 1
    window.show()
    window.raise_()
    window.activateWindow()
    return app.exec()


if __name__ == "__main__":
    raise SystemExit(main())
