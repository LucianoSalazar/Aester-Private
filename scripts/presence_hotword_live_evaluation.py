from __future__ import annotations

import argparse
import json
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

from PySide6.QtCore import QTimer, Qt
from PySide6.QtWidgets import QApplication, QLabel, QMessageBox, QPushButton, QVBoxLayout, QWidget

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from presence.hotword import HotwordService  # noqa: E402


LEGACY_ATTEMPTS = [
    "Corpus histórico 1/5: reproduce la misma condición del intento original 1",
    "Corpus histórico 2/5: reproduce la misma condición del intento original 2",
    "Corpus histórico 3/5: reproduce la misma condición del intento original 3",
    "Corpus histórico 4/5: reproduce la misma condición del intento original 4",
    "Corpus histórico 5/5: reproduce la misma condición del intento original 5",
]
ADDITIONAL_ATTEMPTS = [
    "Uso normal: sentado, voz natural, ~60 cm del micrófono",
    "Uso normal: pronunciación algo más rápida",
    "Uso normal: pronunciación algo más lenta",
    "Uso normal: tono más bajo",
    "Uso normal: tono más alto",
    "Uso normal: ~1,2 m del micrófono",
    "Uso normal: mirando levemente hacia un lado",
    "Uso normal: después de una pausa breve",
    "Uso normal: con el ruido habitual de la habitación",
    "Uso normal: pronunciación espontánea, no ensayada",
]


class EvaluationWindow(QWidget):
    def __init__(
        self,
        mode: str,
        duration_seconds: int,
        output: Path,
        hard_negative_dir: Path | None = None,
        auto_start: bool = False,
    ) -> None:
        super().__init__()
        self.mode = mode
        self.duration_seconds = duration_seconds
        self.output = output
        self.hard_negative_dir = hard_negative_dir
        self.auto_start = auto_start
        self.service = HotwordService(ROOT, can_listen=lambda: True)
        self.service.activated.connect(self._detected)
        self.started_at = 0.0
        self.armed = False
        self.attempt_index = 0
        self.attempts: list[dict] = []
        self.false_positives = 0
        self.ambient_detection_scores: list[float | None] = []
        self.provider_at_start = self.service.provider

        self.setWindowTitle("Aester · evaluación local de hotword")
        self.setWindowFlag(Qt.WindowType.WindowStaysOnTopHint, True)
        self.setMinimumSize(720, 330)
        self.title = QLabel()
        self.title.setStyleSheet("font-size: 22px; font-weight: 600;")
        self.progress = QLabel()
        self.progress.setStyleSheet("font-size: 18px;")
        self.instruction = QLabel()
        self.instruction.setWordWrap(True)
        self.instruction.setStyleSheet("font-size: 20px; color: #0a6;")
        self.status = QLabel()
        self.status.setWordWrap(True)
        self.button = QPushButton()
        self.button.setMinimumHeight(58)
        self.button.setStyleSheet("font-size: 20px;")
        self.button.clicked.connect(self._start_step)
        layout = QVBoxLayout(self)
        for widget in (self.title, self.progress, self.instruction, self.status, self.button):
            layout.addWidget(widget)

        status = self.service.status()
        if self.provider_at_start != "openwakeword":
            raise RuntimeError(f"Se requiere openwakeword, proveedor actual={self.provider_at_start}: {status}")
        if not self.service.start():
            raise RuntimeError(f"No se pudo iniciar el hotword: {status}")
        if mode == "recall":
            self.conditions = LEGACY_ATTEMPTS + ADDITIONAL_ATTEMPTS
            self.title.setText("Recall real de aester.onnx · 15 intentos")
            self.button.setText("Iniciar intento")
            self._refresh_recall()
        else:
            self.conditions = []
            self.title.setText("Falsos positivos · ambiente local")
            self.progress.setText(f"Duración: {duration_seconds} s")
            self.instruction.setText(
                "Mantén el ambiente de uso normal y no digas ‘Aester’ durante la ventana. "
                "El audio no se guarda."
            )
            self.status.setText("Listo para comenzar con openWakeWord")
            self.button.setText("Iniciar ambiente")
            if auto_start:
                QTimer.singleShot(500, self._start_step)

    def _refresh_recall(self) -> None:
        if self.attempt_index >= len(self.conditions):
            return
        self.progress.setText(f"Intento {self.attempt_index + 1} de {len(self.conditions)}")
        self.instruction.setText(self.conditions[self.attempt_index])
        self.status.setText("Pulsa iniciar; tras la cuenta breve di sólo ‘Aester’ una vez.")

    def _start_step(self) -> None:
        if self.armed:
            return
        if self.mode == "ambient":
            self.button.setEnabled(False)
            self.armed = True
            self.started_at = time.monotonic()
            self.service.set_paused(False)
            self.status.setText("Ambiente en curso: 0 falsos positivos")
            self._ambient_tick()
            return
        self.button.setEnabled(False)
        self.status.setText("Prepárate…")
        QTimer.singleShot(800, self._arm_recall)

    def _arm_recall(self) -> None:
        self.service.take_command_preroll()
        self.status.setText("Calibrando 1,8 s de ambiente… aún no hables")
        self.service.set_paused(False)
        QTimer.singleShot(1800, self._begin_recall_window)

    def _begin_recall_window(self) -> None:
        self.started_at = time.monotonic()
        self.armed = True
        self.status.setText("ESCUCHANDO 5 s — di ‘Aester’ ahora")
        QTimer.singleShot(5000, self._recall_timeout)

    def _detected(self) -> None:
        preroll = self.service.take_command_preroll()
        if not self.armed:
            return
        if self.mode == "ambient":
            self.false_positives += 1
            self.ambient_detection_scores.append(self.service.last_detection_score)
            if self.hard_negative_dir is not None and preroll:
                self.hard_negative_dir.mkdir(parents=True, exist_ok=True)
                (self.hard_negative_dir / f"hard_negative_{self.false_positives:03d}.wav").write_bytes(preroll)
            self.status.setText(f"Ambiente en curso: {self.false_positives} falsos positivos")
            return
        elapsed_ms = round((time.monotonic() - self.started_at) * 1000, 1)
        self.service.set_paused(True)
        self.armed = False
        self._record_attempt(True, elapsed_ms)

    def _recall_timeout(self) -> None:
        if not self.armed or self.mode != "recall":
            return
        self.service.set_paused(True)
        self.armed = False
        self._record_attempt(False, None)

    def _record_attempt(self, detected: bool, latency_ms: float | None) -> None:
        self.attempts.append(
            {
                "attempt": self.attempt_index + 1,
                "group": "legacy_corpus_repeat" if self.attempt_index < 5 else "additional_normal_use",
                "condition": self.conditions[self.attempt_index],
                "detected": detected,
                "latency_ms": latency_ms,
                "score": self.service.last_detection_score if detected else None,
                "provider": self.service.provider,
            }
        )
        self.attempt_index += 1
        if self.attempt_index >= len(self.conditions):
            self._finish_recall()
            return
        self.status.setText("Detectado" if detected else "No detectado")
        self._refresh_recall()
        self.button.setEnabled(True)

    def _finish_recall(self) -> None:
        self.service.set_paused(True)
        detected = sum(int(item["detected"]) for item in self.attempts)
        legacy_detected = sum(int(item["detected"]) for item in self.attempts[:5])
        additional_detected = sum(int(item["detected"]) for item in self.attempts[5:])
        evidence = {
            "test": "presence_hotword_live_recall",
            "completed_at_utc": datetime.now(timezone.utc).isoformat(),
            "audio_local_only": True,
            "audio_persisted": False,
            "provider_at_start": self.provider_at_start,
            "provider_at_end": self.service.provider,
            "threshold": self.service.threshold,
            "baseline_documented": {"detected": 3, "attempts": 5, "recall": 0.6},
            "method": {
                "legacy_corpus_repeat_attempts": 5,
                "additional_normal_use_attempts": 10,
                "window_seconds_per_attempt": 5,
            },
            "attempts": self.attempts,
            "after": {
                "detected": detected,
                "attempts": len(self.attempts),
                "recall": round(detected / len(self.attempts), 6),
                "legacy_repeat_recall": round(legacy_detected / 5, 6),
                "additional_recall": round(additional_detected / 10, 6),
            },
        }
        self._write(evidence)
        self.progress.setText(f"Resultado: {detected}/{len(self.attempts)} = {100*detected/len(self.attempts):.1f}%")
        self.instruction.setText("Evaluación terminada; no se guardó audio.")
        self.status.setText(str(self.output))
        self.button.setText("Cerrar")
        self.button.setEnabled(True)
        self.button.clicked.disconnect()
        self.button.clicked.connect(self.close)

    def _ambient_tick(self) -> None:
        if not self.armed:
            return
        elapsed = time.monotonic() - self.started_at
        remaining = max(0, int(round(self.duration_seconds - elapsed)))
        self.progress.setText(f"Restan {remaining} s · falsos positivos: {self.false_positives}")
        if elapsed >= self.duration_seconds:
            self.armed = False
            self.service.set_paused(True)
            evidence = {
                "test": "presence_hotword_ambient_false_positives",
                "completed_at_utc": datetime.now(timezone.utc).isoformat(),
                "audio_local_only": True,
                "audio_persisted": self.hard_negative_dir is not None,
                "provider_at_start": self.provider_at_start,
                "provider_at_end": self.service.provider,
                "threshold": self.service.threshold,
                "duration_seconds": round(elapsed, 3),
                "intended_wakewords": 0,
                "false_positives": self.false_positives,
                "false_positives_per_hour": round(self.false_positives * 3600 / elapsed, 6),
                "detection_scores": self.ambient_detection_scores,
                "hard_negative_raw_captured": (
                    len(list(self.hard_negative_dir.glob("*.wav")))
                    if self.hard_negative_dir is not None
                    else 0
                ),
            }
            self._write(evidence)
            self.instruction.setText("Prueba ambiental terminada; no se guardó audio.")
            self.status.setText(str(self.output))
            self.button.setText("Cerrar")
            self.button.setEnabled(True)
            self.button.clicked.disconnect()
            self.button.clicked.connect(self.close)
            if self.auto_start:
                QTimer.singleShot(250, self.close)
            return
        QTimer.singleShot(1000, self._ambient_tick)

    def _write(self, payload: dict) -> None:
        self.output.parent.mkdir(parents=True, exist_ok=True)
        self.output.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    def closeEvent(self, event) -> None:  # noqa: N802 - Qt API
        self.service.stop()
        event.accept()


def main() -> int:
    parser = argparse.ArgumentParser(description="Evalúa recall o falsos positivos del hotword local.")
    parser.add_argument("--mode", choices=("recall", "ambient"), required=True)
    parser.add_argument("--duration-seconds", type=int, default=300)
    parser.add_argument("--output", type=Path)
    parser.add_argument("--hard-negative-dir", type=Path)
    parser.add_argument("--auto-start", action="store_true")
    args = parser.parse_args()
    output = args.output or ROOT / "runtime" / (
        "presence_hotword_recall_after.json"
        if args.mode == "recall"
        else "presence_hotword_ambient_5m.json"
    )
    app = QApplication([])
    try:
        window = EvaluationWindow(
            args.mode,
            max(60, args.duration_seconds),
            output,
            args.hard_negative_dir.resolve() if args.hard_negative_dir else None,
            args.auto_start,
        )
    except Exception as exc:
        QMessageBox.critical(None, "Evaluación hotword", str(exc))
        return 1
    window.show()
    window.raise_()
    window.activateWindow()
    return app.exec()


if __name__ == "__main__":
    raise SystemExit(main())
