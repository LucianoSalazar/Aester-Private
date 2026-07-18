from __future__ import annotations

import math
from dataclasses import dataclass

from PySide6.QtCore import QPoint, QRect, QSettings, Qt, QTimer, Signal
from PySide6.QtGui import QColor, QFont, QMouseEvent, QPainter, QPen, QRadialGradient
from PySide6.QtWidgets import QApplication, QWidget


@dataclass(frozen=True)
class OrbStyle:
    accent: str
    core: str
    speed: float
    pulse: float


# Traducción nativa de los estados semánticos de AvatarPresence v2.
ORB_STYLES = {
    "dormida": OrbStyle("#50708d", "#0b1724", 0.28, 0.18),
    "escuchando": OrbStyle("#66e7ff", "#082638", 1.25, 0.75),
    "pensando": OrbStyle("#ac82ff", "#1b1035", 1.8, 0.58),
    "hablando": OrbStyle("#67ffd2", "#07362d", 2.15, 0.88),
    "ejecutando": OrbStyle("#ffd36a", "#392708", 2.6, 0.68),
    "continuo": OrbStyle("#58d9ff", "#07314a", 1.45, 0.82),
    "silenciado": OrbStyle("#ff6b7d", "#321018", 0.18, 0.12),
    "error": OrbStyle("#ff5f78", "#3b0913", 0.9, 0.95),
}

STATE_LABELS = {
    "dormida": "HOTWORD",
    "escuchando": "ESCUCHANDO",
    "pensando": "PROCESANDO",
    "hablando": "HABLANDO",
    "ejecutando": "ACCIÓN",
    "continuo": "CONTINUO",
    "silenciado": "MIC OFF",
    "error": "ERROR",
}


class PresenceOrb(QWidget):
    activated = Signal()
    microphone_toggled = Signal()
    state_changed = Signal(str)

    def __init__(self, logger=None) -> None:
        super().__init__()
        self.logger = logger
        self.state = "dormida"
        self.microphone_active = False
        self.microphone_muted = False
        self.continuous_enabled = False
        self._phase = 0.0
        self._drag_origin: QPoint | None = None
        self._window_origin: QPoint | None = None
        self._did_drag = False
        self._pressed_mic = False
        self._settings = QSettings("Aester", "Presence")
        self.setObjectName("aesterPresenceOrb")
        self.setFixedSize(176, 176)
        self.setAttribute(Qt.WidgetAttribute.WA_TranslucentBackground, True)
        self.setAttribute(Qt.WidgetAttribute.WA_ShowWithoutActivating, True)
        self.setFocusPolicy(Qt.FocusPolicy.NoFocus)
        self.setWindowFlags(
            Qt.WindowType.FramelessWindowHint
            | Qt.WindowType.Tool
            | Qt.WindowType.WindowStaysOnTopHint
            | Qt.WindowType.WindowDoesNotAcceptFocus
        )
        self._restore_position()
        self._timer = QTimer(self)
        self._timer.setInterval(33)
        self._timer.timeout.connect(self._tick)
        self._timer.start()

    @property
    def available_states(self) -> tuple[str, ...]:
        return tuple(ORB_STYLES)

    def set_state(self, state: str) -> None:
        if state not in ORB_STYLES:
            raise ValueError(f"Estado de Presence desconocido: {state}")
        if state == self.state:
            return
        self.state = state
        self.update()
        self.state_changed.emit(state)
        if self.logger:
            self.logger.info("orb.state=%s", state)

    def set_microphone_active(self, active: bool) -> None:
        active = bool(active)
        if active == self.microphone_active:
            return
        self.microphone_active = active
        self.update()
        if self.logger:
            self.logger.info("orb.microphone_active=%s", active)

    @property
    def microphone_button_rect(self) -> QRect:
        return QRect(self.width() - 50, self.height() - 50, 32, 32)

    def set_presence_snapshot(self, snapshot: dict) -> None:
        self.microphone_muted = bool(snapshot.get("muted"))
        self.continuous_enabled = bool(snapshot.get("continuous_enabled"))
        self.setToolTip(
            "Aester Presence — micrófono apagado"
            if self.microphone_muted
            else "Aester Presence — hotword activo"
        )
        self.update()

    def _tick(self) -> None:
        style = ORB_STYLES[self.state]
        self._phase = (self._phase + 0.033 * style.speed) % (math.tau * 100)
        self.update()

    def paintEvent(self, _event) -> None:
        painter = QPainter(self)
        painter.setRenderHint(QPainter.RenderHint.Antialiasing)
        center = self.rect().center()
        style = ORB_STYLES[self.state]
        accent = QColor(style.accent)
        pulse = (math.sin(self._phase * 2.0) + 1.0) * 0.5
        radius = 54.0 + pulse * (3.0 + style.pulse * 6.0)

        for spread, alpha in ((30, 16), (20, 26), (11, 42)):
            glow = QColor(accent)
            glow.setAlpha(alpha)
            painter.setPen(Qt.PenStyle.NoPen)
            painter.setBrush(glow)
            painter.drawEllipse(center, radius + spread, radius + spread)

        gradient = QRadialGradient(center.x() - 14, center.y() - 18, radius * 1.4)
        light = QColor(accent).lighter(145)
        light.setAlpha(245)
        gradient.setColorAt(0.0, light)
        gradient.setColorAt(0.34, QColor(style.accent))
        gradient.setColorAt(0.72, QColor(style.core))
        gradient.setColorAt(1.0, QColor("#02070d"))
        painter.setBrush(gradient)
        painter.setPen(QPen(QColor(accent.red(), accent.green(), accent.blue(), 150), 1.5))
        painter.drawEllipse(center, radius, radius)

        painter.setBrush(Qt.BrushStyle.NoBrush)
        for index in range(3):
            ring_color = QColor(accent)
            ring_color.setAlpha(95 - index * 22)
            pen = QPen(ring_color, 2.1 - index * 0.35)
            pen.setCapStyle(Qt.PenCapStyle.RoundCap)
            painter.setPen(pen)
            ring_radius = radius + 7 + index * 8
            angle = int((self._phase * (72 + index * 24) + index * 86) * 16)
            span = int((92 - index * 13) * 16)
            painter.drawArc(
                int(center.x() - ring_radius),
                int(center.y() - ring_radius),
                int(ring_radius * 2),
                int(ring_radius * 2),
                angle,
                span,
            )

        core = QColor("#eaffff")
        core.setAlpha(210)
        painter.setPen(Qt.PenStyle.NoPen)
        painter.setBrush(core)
        painter.drawEllipse(center, 5.5 + pulse * 1.5, 5.5 + pulse * 1.5)
        if self.microphone_active:
            mic_color = QColor("#ff526d")
            painter.setBrush(mic_color)
            painter.setPen(QPen(QColor("#ffd5dc"), 1.5))
            painter.drawEllipse(self.width() - 37, 24, 13, 13)

        label_font = QFont(self.font())
        label_font.setPixelSize(8)
        label_font.setBold(True)
        painter.setFont(label_font)
        painter.setPen(QColor("#dffbff"))
        painter.drawText(QRect(36, self.height() - 37, 88, 18), Qt.AlignmentFlag.AlignCenter, STATE_LABELS[self.state])

        button = self.microphone_button_rect
        button_color = QColor("#ff5f78" if self.microphone_muted else "#163c4b")
        button_color.setAlpha(235)
        painter.setBrush(button_color)
        painter.setPen(QPen(QColor("#ffd6dc" if self.microphone_muted else "#77edff"), 1.4))
        painter.drawEllipse(button)
        cx, cy = button.center().x(), button.center().y()
        painter.setBrush(Qt.BrushStyle.NoBrush)
        painter.setPen(QPen(QColor("#ffffff"), 1.8, Qt.PenStyle.SolidLine, Qt.PenCapStyle.RoundCap))
        painter.drawRoundedRect(QRect(cx - 4, cy - 7, 8, 12), 4, 4)
        painter.drawArc(QRect(cx - 7, cy - 4, 14, 13), 180 * 16, 180 * 16)
        painter.drawLine(cx, cy + 7, cx, cy + 10)
        painter.drawLine(cx - 4, cy + 10, cx + 4, cy + 10)
        if self.microphone_muted:
            painter.setPen(QPen(QColor("#ffffff"), 2.2, Qt.PenStyle.SolidLine, Qt.PenCapStyle.RoundCap))
            painter.drawLine(button.left() + 7, button.bottom() - 7, button.right() - 7, button.top() + 7)
        painter.end()

    def mousePressEvent(self, event: QMouseEvent) -> None:
        if event.button() == Qt.MouseButton.LeftButton:
            self._pressed_mic = self.microphone_button_rect.contains(event.position().toPoint())
            if self._pressed_mic:
                event.accept()
                return
            self._drag_origin = event.globalPosition().toPoint()
            self._window_origin = self.pos()
            self._did_drag = False
            event.accept()

    def mouseMoveEvent(self, event: QMouseEvent) -> None:
        if self._pressed_mic:
            event.accept()
            return
        if self._drag_origin is None or self._window_origin is None:
            return
        delta = event.globalPosition().toPoint() - self._drag_origin
        if delta.manhattanLength() > QApplication.startDragDistance():
            self._did_drag = True
        self.move(self._window_origin + delta)
        event.accept()

    def mouseReleaseEvent(self, event: QMouseEvent) -> None:
        if event.button() != Qt.MouseButton.LeftButton:
            return
        if self._pressed_mic:
            if self.microphone_button_rect.contains(event.position().toPoint()):
                self.microphone_toggled.emit()
            self._pressed_mic = False
            event.accept()
            return
        if self._drag_origin is None:
            return
        if self._did_drag:
            self._save_position()
        else:
            self.activated.emit()
        self._drag_origin = None
        self._window_origin = None
        event.accept()

    def _restore_position(self) -> None:
        saved = self._settings.value("orb_position")
        if isinstance(saved, QPoint):
            self.move(saved)
            return
        screen = QApplication.primaryScreen()
        if screen:
            area = screen.availableGeometry()
            self.move(area.right() - self.width() - 28, area.bottom() - self.height() - 28)

    def _save_position(self) -> None:
        self._settings.setValue("orb_position", self.pos())
        self._settings.sync()
