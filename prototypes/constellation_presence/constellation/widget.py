"""Native Qt renderer for the Aester constellation."""

from __future__ import annotations

import time

from PySide6.QtCore import QPointF, QRectF, Qt, QTimer, Signal
from PySide6.QtGui import QColor, QFont, QLinearGradient, QMouseEvent, QPainter, QPainterPath, QPen, QRadialGradient
from PySide6.QtWidgets import QWidget

from .engine import ConstellationEngine
from .fonts import ensure_application_font
from .model import PerformanceMode, SceneFrame
from .palette import PALETTE, RGB
from .states import STATE_SPECS


def _qcolor(color: RGB, alpha: float = 1.0) -> QColor:
    return QColor(color[0], color[1], color[2], max(0, min(255, round(alpha * 255))))


class ConstellationWidget(QWidget):
    """A scalable central or transparent companion constellation."""

    state_changed = Signal(str)

    def __init__(
        self,
        parent: QWidget | None = None,
        *,
        mode: PerformanceMode = PerformanceMode.BALANCED,
        transparent: bool = False,
        show_hud: bool = True,
    ) -> None:
        super().__init__(parent)
        self.engine = ConstellationEngine(mode)
        self._font_family = ensure_application_font()
        self.transparent = transparent
        self.show_hud = show_hud and not transparent
        self._last_tick = time.perf_counter()
        self.frames_rendered = 0
        self._status_label = "REPOSO"
        self.setMinimumSize(16, 16) if transparent else self.setMinimumSize(320, 220)
        self.setMouseTracking(True)
        if transparent:
            self.setAttribute(Qt.WidgetAttribute.WA_TranslucentBackground, True)
        self._timer = QTimer(self)
        self._timer.setTimerType(Qt.TimerType.PreciseTimer)
        self._timer.timeout.connect(self._tick)
        self._apply_timer_interval()
        self._timer.start()

    @property
    def state(self) -> str:
        return self.engine.state

    @property
    def available_states(self) -> tuple[str, ...]:
        return self.engine.available_states

    def set_state(self, state: str) -> None:
        self.engine.set_state(state)
        self._status_label = STATE_SPECS[state].label
        self.state_changed.emit(state)
        self.update()

    def set_mode(self, mode: PerformanceMode | str) -> None:
        self.engine.set_mode(mode)
        self._apply_timer_interval()
        self.update()

    def set_audio_level(self, level: float) -> None:
        self.engine.set_audio_level(level)

    def _apply_timer_interval(self) -> None:
        self._timer.setInterval(max(16, round(1000 / self.engine.profile.fps)))

    def _tick(self) -> None:
        now = time.perf_counter()
        self.engine.advance(now - self._last_tick)
        self._last_tick = now
        self.update()

    def mouseMoveEvent(self, event: QMouseEvent) -> None:
        if self.width() and self.height():
            self.engine.set_pointer(
                (event.position().x() / self.width(), event.position().y() / self.height())
            )
        super().mouseMoveEvent(event)

    def leaveEvent(self, event) -> None:
        self.engine.set_pointer(None)
        super().leaveEvent(event)

    def paintEvent(self, _event) -> None:
        self.frames_rendered += 1
        painter = QPainter(self)
        painter.setRenderHint(QPainter.RenderHint.Antialiasing, True)
        painter.setRenderHint(QPainter.RenderHint.SmoothPixmapTransform, True)
        if not self.transparent:
            self._paint_background(painter)
        inset = 26.0 if self.show_hud else 4.0
        frame = self.engine.frame(max(1.0, self.width() - inset * 2), max(1.0, self.height() - inset * 2))
        painter.save()
        painter.translate(inset, inset)
        self._paint_scene(painter, frame)
        painter.restore()
        if self.show_hud:
            self._paint_hud(painter)
        painter.end()

    def _paint_background(self, painter: QPainter) -> None:
        rect = QRectF(self.rect()).adjusted(1.0, 1.0, -1.0, -1.0)
        gradient = QLinearGradient(rect.topLeft(), rect.bottomRight())
        gradient.setColorAt(0.0, QColor("#080A1A"))
        gradient.setColorAt(0.55, QColor("#030510"))
        gradient.setColorAt(1.0, QColor("#070315"))
        painter.setPen(QPen(QColor(138, 92, 255, 82), 1.0))
        painter.setBrush(gradient)
        painter.drawRoundedRect(rect, 22.0, 22.0)

        aura = QRadialGradient(rect.center(), min(rect.width(), rect.height()) * 0.72)
        aura.setColorAt(0.0, QColor(61, 123, 255, 28))
        aura.setColorAt(0.55, QColor(138, 92, 255, 10))
        aura.setColorAt(1.0, QColor(3, 4, 14, 0))
        painter.setPen(Qt.PenStyle.NoPen)
        painter.setBrush(aura)
        painter.drawRoundedRect(rect.adjusted(2.0, 2.0, -2.0, -2.0), 20.0, 20.0)

    def _paint_scene(self, painter: QPainter, frame: SceneFrame) -> None:
        view_factor = max(0.38, min(1.0, min(self.width(), self.height()) / 180.0))
        if frame.rings:
            center = QPointF(
                sum(node.x for node in frame.nodes) / len(frame.nodes),
                sum(node.y for node in frame.nodes) / len(frame.nodes),
            )
            painter.setBrush(Qt.BrushStyle.NoBrush)
            for index, radius in enumerate(frame.rings):
                alpha = 0.25 - index * 0.055
                painter.setPen(QPen(_qcolor(frame.color, alpha), 1.1 - index * 0.16))
                painter.drawEllipse(center, radius, radius * 0.58)

        for edge in frame.connections:
            start = frame.nodes[edge.start]
            end = frame.nodes[edge.end]
            end_x = start.x + (end.x - start.x) * edge.progress
            end_y = start.y + (end.y - start.y) * edge.progress
            glow = _qcolor(edge.color, edge.alpha * 0.18)
            painter.setPen(QPen(glow, edge.width + 3.2 * view_factor, Qt.PenStyle.SolidLine, Qt.PenCapStyle.RoundCap))
            painter.drawLine(QPointF(start.x, start.y), QPointF(end_x, end_y))
            painter.setPen(QPen(_qcolor(edge.color, edge.alpha), edge.width, Qt.PenStyle.SolidLine, Qt.PenCapStyle.RoundCap))
            painter.drawLine(QPointF(start.x, start.y), QPointF(end_x, end_y))

        for particle in sorted(frame.particles, key=lambda item: item.depth):
            painter.setPen(Qt.PenStyle.NoPen)
            painter.setBrush(_qcolor(particle.color, particle.alpha * 0.22))
            painter.drawEllipse(
                QPointF(particle.x, particle.y),
                particle.radius * (1.35 + view_factor),
                particle.radius * (1.35 + view_factor),
            )
            painter.setBrush(_qcolor(particle.color, particle.alpha))
            painter.drawEllipse(QPointF(particle.x, particle.y), particle.radius, particle.radius)

        for node in sorted(frame.nodes, key=lambda item: item.depth):
            self._paint_node(painter, node, frame.glow)

    def _paint_node(self, painter: QPainter, node, glow: float) -> None:
        layers = self.engine.profile.glow_layers
        painter.setPen(Qt.PenStyle.NoPen)
        for layer in range(layers, 0, -1):
            radius = node.radius + layer * (3.2 + node.depth * 2.0)
            alpha = node.energy * glow * 0.12 / layer
            painter.setBrush(_qcolor(node.color, alpha))
            painter.drawEllipse(QPointF(node.x, node.y), radius, radius)

        gradient = QRadialGradient(QPointF(node.x - node.radius * 0.22, node.y - node.radius * 0.22), node.radius * 1.45)
        gradient.setColorAt(0.0, QColor(255, 255, 255, min(255, round(248 * node.energy))))
        gradient.setColorAt(0.28, _qcolor(node.color, min(1.0, node.energy)))
        gradient.setColorAt(1.0, _qcolor(node.color, 0.08))
        painter.setBrush(gradient)
        painter.drawEllipse(QPointF(node.x, node.y), node.radius, node.radius)

        if node.energy > 0.91:
            pen = QPen(_qcolor(node.color, (node.energy - 0.9) * 2.8), 0.72)
            painter.setPen(pen)
            painter.drawLine(QPointF(node.x - node.radius * 2.2, node.y), QPointF(node.x + node.radius * 2.2, node.y))
            painter.drawLine(QPointF(node.x, node.y - node.radius * 2.2), QPointF(node.x, node.y + node.radius * 2.2))

    def _paint_hud(self, painter: QPainter) -> None:
        eyebrow = QFont(self._font_family, 8)
        eyebrow.setLetterSpacing(QFont.SpacingType.AbsoluteSpacing, 2.3)
        painter.setFont(eyebrow)
        painter.setPen(QColor(PALETTE["blanco_palido"]))
        painter.drawText(QRectF(24, 17, 240, 20), "AESTER PRESENCE")

        state_font = QFont(self._font_family, 8)
        state_font.setLetterSpacing(QFont.SpacingType.AbsoluteSpacing, 1.5)
        painter.setFont(state_font)
        painter.setPen(QColor(177, 143, 255, 225))
        painter.drawText(QRectF(self.width() - 180, 18, 150, 20), Qt.AlignmentFlag.AlignRight, self._status_label)

        path = QPainterPath()
        path.moveTo(24, self.height() - 20)
        path.lineTo(self.width() - 24, self.height() - 20)
        painter.setPen(QPen(QColor(138, 92, 255, 35), 1.0))
        painter.drawPath(path)
