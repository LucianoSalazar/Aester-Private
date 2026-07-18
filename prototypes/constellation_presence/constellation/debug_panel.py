"""Interactive state laboratory for the isolated visual prototype."""

from __future__ import annotations

from PySide6.QtCore import Qt, QTimer
from PySide6.QtWidgets import (
    QComboBox,
    QFrame,
    QGridLayout,
    QHBoxLayout,
    QLabel,
    QMainWindow,
    QPushButton,
    QSlider,
    QVBoxLayout,
    QWidget,
)

from .model import PerformanceMode
from .desktop import FloatingPresenceWindow
from .states import STATE_ORDER, STATE_SPECS
from .widget import ConstellationWidget


class PrototypeWindow(QMainWindow):
    """A dark, self-contained debug surface; it has no production integrations."""

    def __init__(self) -> None:
        super().__init__()
        self.setWindowTitle("Aester Presence — Laboratorio de Constelación")
        self.resize(1120, 720)
        self.setMinimumSize(900, 620)
        root = QWidget()
        self.setCentralWidget(root)
        layout = QVBoxLayout(root)
        layout.setContentsMargins(24, 20, 24, 22)
        layout.setSpacing(16)

        header = QHBoxLayout()
        title_box = QVBoxLayout()
        title = QLabel("AESTER PRESENCE")
        title.setObjectName("title")
        subtitle = QLabel("UNA CONSTELACIÓN QUE PIENSA  ·  PROTOTIPO VISUAL AISLADO")
        subtitle.setObjectName("subtitle")
        title_box.addWidget(title)
        title_box.addWidget(subtitle)
        header.addLayout(title_box)
        header.addStretch()
        isolated = QLabel("●  QT NATIVO  /  SIN BACKEND")
        isolated.setObjectName("badge")
        header.addWidget(isolated)
        layout.addLayout(header)

        body = QHBoxLayout()
        body.setSpacing(18)
        self.preview = ConstellationWidget(mode=PerformanceMode.BALANCED)
        self.preview.setMinimumSize(620, 500)
        body.addWidget(self.preview, 3)
        body.addWidget(self._build_controls(), 2)
        layout.addLayout(body, 1)
        self._apply_style()

        self.companion = FloatingPresenceWindow()
        self.companion.activated.connect(self.raise_)
        self.companion.listen_requested.connect(lambda: self.set_state("escuchando"))

        self._audio_phase = 0
        self._audio_timer = QTimer(self)
        self._audio_timer.timeout.connect(self._animate_audio)
        self._audio_timer.start(55)

    def _build_controls(self) -> QWidget:
        panel = QFrame()
        panel.setObjectName("controls")
        layout = QVBoxLayout(panel)
        layout.setContentsMargins(18, 18, 18, 18)
        layout.setSpacing(12)

        label = QLabel("ESTADOS VISUALES")
        label.setObjectName("section")
        layout.addWidget(label)
        grid = QGridLayout()
        grid.setHorizontalSpacing(8)
        grid.setVerticalSpacing(8)
        self.state_buttons: dict[str, QPushButton] = {}
        for index, state in enumerate(STATE_ORDER):
            button = QPushButton(STATE_SPECS[state].label.title())
            button.setCheckable(True)
            button.setProperty("state", state)
            button.clicked.connect(lambda _checked=False, value=state: self.set_state(value))
            grid.addWidget(button, index // 3, index % 3)
            self.state_buttons[state] = button
        layout.addLayout(grid)
        self.state_buttons["reposo"].setChecked(True)

        layout.addSpacing(4)
        mode_label = QLabel("RENDIMIENTO")
        mode_label.setObjectName("section")
        layout.addWidget(mode_label)
        self.mode_combo = QComboBox()
        for mode in PerformanceMode:
            self.mode_combo.addItem(mode.value.replace("_", " ").title(), mode.value)
        self.mode_combo.setCurrentIndex(1)
        self.mode_combo.currentIndexChanged.connect(self._change_mode)
        layout.addWidget(self.mode_combo)

        audio_row = QHBoxLayout()
        audio_label = QLabel("AMPLITUD")
        audio_label.setObjectName("micro")
        self.audio_value = QLabel("42%")
        self.audio_value.setObjectName("value")
        audio_row.addWidget(audio_label)
        audio_row.addStretch()
        audio_row.addWidget(self.audio_value)
        layout.addLayout(audio_row)
        self.audio_slider = QSlider(Qt.Orientation.Horizontal)
        self.audio_slider.setRange(0, 100)
        self.audio_slider.setValue(42)
        self.audio_slider.valueChanged.connect(self._set_audio)
        layout.addWidget(self.audio_slider)

        self.companion_button = QPushButton("Mostrar compañera de escritorio")
        self.companion_button.setCheckable(True)
        self.companion_button.clicked.connect(self._toggle_companion)
        layout.addWidget(self.companion_button)
        layout.addStretch()

        hint = QLabel("Mueve el cursor sobre la constelación para probar la respuesta espacial. Los estados no consumen señales reales de audio ni Presence.")
        hint.setWordWrap(True)
        hint.setObjectName("hint")
        layout.addWidget(hint)
        return panel

    def set_state(self, state: str) -> None:
        for key, button in self.state_buttons.items():
            button.setChecked(key == state)
        self.preview.set_state(state)
        self.companion.set_state(state)

    def _change_mode(self) -> None:
        self.preview.set_mode(self.mode_combo.currentData())
        self.companion.set_mode(self.mode_combo.currentData())

    def _set_audio(self, value: int) -> None:
        self.audio_value.setText(f"{value}%")
        self.preview.set_audio_level(value / 100.0)
        self.companion.set_audio_level(value / 100.0)

    def _toggle_companion(self, visible: bool) -> None:
        self.companion.setVisible(visible)
        self.companion_button.setText(
            "Ocultar compañera de escritorio" if visible else "Mostrar compañera de escritorio"
        )

    def closeEvent(self, event) -> None:
        self.companion.close()
        super().closeEvent(event)

    def _animate_audio(self) -> None:
        if self.preview.state not in {"escuchando", "hablando"}:
            return
        self._audio_phase = (self._audio_phase + 1) % 48
        triangular = 1.0 - abs(self._audio_phase - 24) / 24
        value = round(18 + triangular * 66)
        self.audio_slider.blockSignals(True)
        self.audio_slider.setValue(value)
        self.audio_slider.blockSignals(False)
        self._set_audio(value)

    def _apply_style(self) -> None:
        self.setStyleSheet(
            """
            QMainWindow, QWidget { background: #03040e; color: #e6e9ff; font-family: 'Segoe UI'; }
            QLabel#title { font-size: 24px; font-weight: 300; letter-spacing: 7px; }
            QLabel#subtitle { color: #b685f2; font-size: 10px; letter-spacing: 2px; }
            QLabel#badge { color: #64f5c1; border: 1px solid rgba(100,245,193,0.28); border-radius: 11px; padding: 6px 11px; font-size: 9px; }
            QFrame#controls { background: #080a19; border: 1px solid rgba(138,92,255,0.25); border-radius: 20px; }
            QLabel#section { color: #c894ff; font-size: 10px; font-weight: 600; letter-spacing: 2px; }
            QLabel#micro { color: #8b8ba7; font-size: 9px; letter-spacing: 1px; }
            QLabel#value { color: #00e6ff; font-size: 10px; }
            QLabel#hint { color: #77758d; font-size: 10px; line-height: 1.4; }
            QPushButton { background: #0c0e20; color: #b7b7c9; border: 1px solid #20223a; border-radius: 8px; padding: 7px 5px; font-size: 9px; }
            QPushButton:hover { color: #ffffff; border-color: #8a5cff; background: #12142c; }
            QPushButton:checked { color: #ffffff; border-color: #b77aff; background: #211341; }
            QComboBox { background: #0c0e20; color: #e6e9ff; border: 1px solid #2a2b46; border-radius: 8px; padding: 8px; }
            QComboBox QAbstractItemView { background: #0c0e20; selection-background-color: #382265; }
            QSlider::groove:horizontal { height: 3px; background: #23233b; border-radius: 1px; }
            QSlider::sub-page:horizontal { background: #8a5cff; }
            QSlider::handle:horizontal { background: #e6e9ff; width: 12px; margin: -5px 0; border-radius: 6px; }
            """
        )
