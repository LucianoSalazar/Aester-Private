from __future__ import annotations

import math
import random
import time
from dataclasses import dataclass
from itertools import combinations
from pathlib import Path

from PySide6.QtCore import QPoint, QPointF, QRect, QRectF, QSettings, Qt, QTimer, Signal
from PySide6.QtGui import QColor, QFont, QFontDatabase, QLinearGradient, QMouseEvent, QPainter, QPen, QRadialGradient
from PySide6.QtWidgets import QApplication, QWidget


@dataclass(frozen=True)
class OrbStyle:
    """Compact native projection of the constellation state specification."""

    accent: str
    label: str
    speed: float
    breathing_period: float
    breath_amount: float
    scale: float
    connection_density: float
    particle_ratio: float
    glow: float
    rings: bool = False
    split: bool = False


# Same visual vocabulary as src/ui/constellation/constellation-engine.js.
# The keys remain the native Presence contract consumed by PresenceVoiceController.
ORB_STYLES = {
    "dormida": OrbStyle("#3D7BFF", "DISPONIBLE", 0.62, 5.8, 0.040, 0.96, 0.22, 0.72, 0.72),
    "reposo": OrbStyle("#3D7BFF", "REPOSO", 0.74, 5.2, 0.050, 1.00, 0.22, 0.78, 0.82),
    "escuchando": OrbStyle("#00E6FF", "ESCUCHANDO", 1.00, 3.8, 0.045, 1.07, 0.34, 1.00, 1.08, rings=True),
    "pensando": OrbStyle("#8A5CFF", "PENSANDO", 1.34, 3.7, 0.055, 1.04, 0.80, 1.00, 1.12),
    "hablando": OrbStyle("#FF4DFF", "HABLANDO", 1.08, 3.3, 0.055, 1.05, 0.46, 1.00, 1.16),
    "ejecutando": OrbStyle("#FFC966", "EJECUTANDO", 1.44, 3.1, 0.055, 1.04, 0.62, 1.00, 1.13),
    "continuo": OrbStyle("#00E6FF", "CONTINUO", 0.94, 4.1, 0.050, 1.03, 0.42, 0.90, 0.96, rings=True),
    "silenciado": OrbStyle("#8A5CFF", "SILENCIADO", 0.42, 9.0, 0.035, 0.86, 0.14, 0.45, 0.46),
    "degradado": OrbStyle("#FF4DFF", "DEGRADADO", 0.72, 4.8, 0.040, 0.96, 0.30, 0.62, 0.66, split=True),
    "error": OrbStyle("#FF6B6B", "ERROR", 0.72, 3.0, 0.045, 0.98, 0.34, 0.65, 0.86),
}

STATE_LABELS = {state: style.label for state, style in ORB_STYLES.items()}

PALE_WHITE = QColor("#E6E9FF")
TIMER_INTERVAL_MS = 42  # 24 FPS: resident and deliberately discreet.
NODE_COUNT = 7
SECONDARY_COUNT = 24
_FONT_FAMILY: str | None = None


@dataclass(frozen=True)
class NodeSeed:
    x: float
    y: float
    depth: float
    phase: float
    orbit_x: float
    orbit_y: float
    weight: float


@dataclass(frozen=True)
class SecondarySeed:
    parent: int
    radius: float
    angle: float
    speed: float
    depth: float
    eccentricity: float
    flicker_phase: float


# Exact primary geometry used by the recovered and web-integrated constellation.
NODE_SEEDS = (
    NodeSeed(-0.78, -0.12, 0.72, 0.3, 0.050, 0.036, 0.74),
    NodeSeed(-0.56, -0.58, 0.48, 1.7, 0.040, 0.052, 0.54),
    NodeSeed(-0.35, 0.45, 0.92, 3.1, 0.055, 0.035, 1.00),
    NodeSeed(-0.10, -0.34, 0.65, 4.6, 0.046, 0.048, 0.68),
    NodeSeed(0.18, 0.12, 1.00, 5.4, 0.036, 0.042, 1.08),
    NodeSeed(0.42, -0.60, 0.58, 2.5, 0.045, 0.036, 0.61),
    NodeSeed(0.58, 0.44, 0.88, 0.9, 0.052, 0.046, 0.90),
)


def _mix_color(left: QColor, right: QColor, amount: float) -> QColor:
    factor = max(0.0, min(1.0, amount))
    return QColor(
        round(left.red() + (right.red() - left.red()) * factor),
        round(left.green() + (right.green() - left.green()) * factor),
        round(left.blue() + (right.blue() - left.blue()) * factor),
    )


def _alpha(color: QColor, amount: float) -> QColor:
    result = QColor(color)
    result.setAlpha(max(0, min(255, round(amount * 255))))
    return result


def _ease_out_cubic(value: float) -> float:
    value = max(0.0, min(1.0, value))
    return 1.0 - (1.0 - value) ** 3


def _presence_font_family() -> str:
    global _FONT_FAMILY
    if _FONT_FAMILY is not None:
        return _FONT_FAMILY
    font_path = Path(__file__).resolve().parents[1] / "assets" / "fonts" / "Inter-Variable.ttf"
    font_id = QFontDatabase.addApplicationFont(str(font_path)) if font_path.is_file() else -1
    families = QFontDatabase.applicationFontFamilies(font_id) if font_id >= 0 else []
    _FONT_FAMILY = families[0] if families else QApplication.font().family()
    return _FONT_FAMILY


class PresenceOrb(QWidget):
    """Small always-on-top native Presence powered by the Aester constellation."""

    activated = Signal()
    microphone_toggled = Signal()
    state_changed = Signal(str)
    visual_identity = "aester-constellation"

    def __init__(self, logger=None) -> None:
        super().__init__()
        self.logger = logger
        self.state = "dormida"
        self.microphone_active = False
        self.microphone_muted = False
        self.continuous_enabled = False
        self._phase = 0.0
        self._state_elapsed = 0.0
        self._transition_elapsed = 1.0
        self._transition_duration = 0.55
        initial = QColor(ORB_STYLES[self.state].accent)
        self._color_from = QColor(initial)
        self._color_to = QColor(initial)
        self._last_tick = time.perf_counter()
        self._audio_level = 0.0
        self.frames_rendered = 0
        self._drag_origin: QPoint | None = None
        self._window_origin: QPoint | None = None
        self._did_drag = False
        self._pressed_mic = False
        self._settings = QSettings("Aester", "Presence")
        self._secondary = self._make_secondary()
        self._edge_order = self._make_edge_order()
        self._font_family = _presence_font_family()

        self.setObjectName("aesterPresenceConstellation")
        self.setFixedSize(228, 164)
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
        self._timer.setTimerType(Qt.TimerType.PreciseTimer)
        self._timer.setInterval(TIMER_INTERVAL_MS)
        self._timer.timeout.connect(self._tick)

    @staticmethod
    def _make_secondary() -> tuple[SecondarySeed, ...]:
        rng = random.Random(108)
        seeds: list[SecondarySeed] = []
        for index in range(SECONDARY_COUNT):
            depth = rng.uniform(0.20, 1.0)
            seeds.append(
                SecondarySeed(
                    parent=index % NODE_COUNT if index < NODE_COUNT * 2 else rng.randrange(NODE_COUNT),
                    radius=rng.uniform(0.055, 0.27) * (0.72 + depth * 0.35),
                    angle=rng.uniform(0.0, math.tau),
                    speed=rng.uniform(0.045, 0.19) * (-1 if index % 4 == 0 else 1),
                    depth=depth,
                    eccentricity=rng.uniform(0.48, 1.0),
                    flicker_phase=rng.uniform(0.0, math.tau),
                )
            )
        return tuple(seeds)

    @staticmethod
    def _make_edge_order() -> tuple[tuple[int, int], ...]:
        pairs = list(combinations(range(NODE_COUNT), 2))
        pairs.sort(
            key=lambda pair: (
                (NODE_SEEDS[pair[0]].x - NODE_SEEDS[pair[1]].x) ** 2
                + (NODE_SEEDS[pair[0]].y - NODE_SEEDS[pair[1]].y) ** 2,
                pair[0] + pair[1],
            )
        )
        return tuple(pairs)

    @property
    def available_states(self) -> tuple[str, ...]:
        return tuple(ORB_STYLES)

    @property
    def microphone_button_rect(self) -> QRect:
        return QRect(self.width() - 42, self.height() - 38, 28, 28)

    def render_metrics(self) -> dict:
        return {
            "renderer": self.visual_identity,
            "target_fps": round(1000 / TIMER_INTERVAL_MS, 1),
            "frames_rendered": self.frames_rendered,
            "node_count": NODE_COUNT,
            "secondary_count": SECONDARY_COUNT,
            "timer_active": self._timer.isActive(),
            "size": (self.width(), self.height()),
        }

    def set_state(self, state: str) -> None:
        if state not in ORB_STYLES:
            raise ValueError(f"Estado de Presence desconocido: {state}")
        if state == self.state:
            return
        self._color_from = self._current_color()
        self._color_to = QColor(ORB_STYLES[state].accent)
        self._transition_elapsed = 0.0
        self._state_elapsed = 0.0
        self.state = state
        self.update()
        self.state_changed.emit(state)
        if self.logger:
            self.logger.info("orb.state=%s", state)

    def set_audio_level(self, level: float) -> None:
        self._audio_level = max(0.0, min(1.0, float(level)))

    def set_microphone_active(self, active: bool) -> None:
        active = bool(active)
        if active == self.microphone_active:
            return
        self.microphone_active = active
        self.update()
        if self.logger:
            self.logger.info("orb.microphone_active=%s", active)

    def set_presence_snapshot(self, snapshot: dict) -> None:
        self.microphone_muted = bool(snapshot.get("muted"))
        self.continuous_enabled = bool(snapshot.get("continuous_enabled"))
        self.setToolTip(
            "Aester Presence — micrófono apagado"
            if self.microphone_muted
            else "Aester Presence — hotword activo"
        )
        self.update()

    def advance_visual(self, seconds: float) -> None:
        """Advance deterministically for tests and visual evidence."""
        remaining = max(0.0, float(seconds))
        while remaining > 0.0:
            step = min(0.1, remaining)
            self._advance(step)
            remaining -= step
        self.update()

    def _tick(self) -> None:
        now = time.perf_counter()
        self._advance(now - self._last_tick)
        self._last_tick = now
        self.update()

    def _advance(self, seconds: float) -> None:
        dt = max(0.0, min(0.1, float(seconds)))
        self._phase = (self._phase + dt * ORB_STYLES[self.state].speed) % (math.tau * 100)
        self._state_elapsed += dt
        self._transition_elapsed = min(
            self._transition_duration,
            self._transition_elapsed + dt,
        )

    def _current_color(self) -> QColor:
        progress = min(1.0, self._transition_elapsed / self._transition_duration)
        smooth = progress * progress * (3.0 - 2.0 * progress)
        return _mix_color(self._color_from, self._color_to, smooth)

    def showEvent(self, event) -> None:
        self._last_tick = time.perf_counter()
        if not self._timer.isActive():
            self._timer.start()
        super().showEvent(event)

    def hideEvent(self, event) -> None:
        self._timer.stop()
        super().hideEvent(event)

    def paintEvent(self, _event) -> None:
        self.frames_rendered += 1
        painter = QPainter(self)
        painter.setRenderHint(QPainter.RenderHint.Antialiasing, True)
        painter.setRenderHint(QPainter.RenderHint.SmoothPixmapTransform, True)
        style = ORB_STYLES[self.state]
        accent = self._current_color()
        self._paint_panel(painter, accent)
        scene_rect = QRectF(14.0, 25.0, self.width() - 28.0, self.height() - 65.0)
        nodes = self._build_nodes(scene_rect, style, accent)
        self._paint_rings(painter, scene_rect, nodes, style, accent)
        self._paint_connections(painter, nodes, style, accent)
        self._paint_particles(painter, scene_rect, nodes, style, accent)
        self._paint_nodes(painter, nodes, style)
        self._paint_hud(painter, style, accent)
        self._paint_microphone(painter)
        painter.end()

    def _paint_panel(self, painter: QPainter, accent: QColor) -> None:
        panel = QRectF(self.rect()).adjusted(1.0, 1.0, -1.0, -1.0)
        gradient = QLinearGradient(panel.topLeft(), panel.bottomRight())
        gradient.setColorAt(0.0, QColor(8, 10, 25, 242))
        gradient.setColorAt(0.58, QColor(3, 4, 14, 238))
        gradient.setColorAt(1.0, QColor(9, 4, 22, 240))
        painter.setBrush(gradient)
        painter.setPen(QPen(_alpha(accent, 0.32), 1.0))
        painter.drawRoundedRect(panel, 18.0, 18.0)

        aura = QRadialGradient(QPointF(self.width() * 0.50, self.height() * 0.48), 118.0)
        aura.setColorAt(0.0, _alpha(accent, 0.10))
        aura.setColorAt(0.58, _alpha(accent, 0.025))
        aura.setColorAt(1.0, QColor(3, 4, 14, 0))
        painter.setPen(Qt.PenStyle.NoPen)
        painter.setBrush(aura)
        painter.drawRoundedRect(panel.adjusted(2.0, 2.0, -2.0, -2.0), 16.0, 16.0)

    def _build_nodes(self, rect: QRectF, style: OrbStyle, accent: QColor) -> list[dict]:
        breathing = 1.0 + math.sin(
            self._state_elapsed * math.tau / style.breathing_period
        ) * style.breath_amount
        scale = style.scale * breathing
        center_x = rect.center().x()
        center_y = rect.center().y() + 1.0
        radius_x = rect.width() * 0.33 * scale
        radius_y = rect.height() * 0.31 * scale
        split = (
            math.sin(math.pi * min(1.0, self._state_elapsed / 1.8)) * rect.width() * 0.075
            if style.split
            else 0.0
        )
        nodes: list[dict] = []
        for index, seed in enumerate(NODE_SEEDS):
            drift_x = math.sin(self._phase * 0.42 + seed.phase) * seed.orbit_x
            drift_y = math.cos(self._phase * 0.36 + seed.phase * 1.17) * seed.orbit_y
            x = center_x + (seed.x + drift_x) * radius_x
            y = center_y + (seed.y + drift_y) * radius_y
            if split:
                x += split * (-1.0 if index % 2 else 1.0)
            if self.state == "escuchando":
                radial = (0.018 + self._audio_level * 0.055) * min(rect.width(), rect.height())
                x += math.cos(seed.phase) * radial * (0.45 + seed.depth * 0.55)
                y += math.sin(seed.phase) * radial * (0.45 + seed.depth * 0.55)

            energy = 0.82 + math.sin(self._phase * 1.4 + seed.phase) * 0.12
            if self.state == "hablando":
                envelope = self._audio_level if self._audio_level > 0.02 else (math.sin(self._state_elapsed * 9.0) + 1.0) * 0.32
                energy = 0.78 + envelope * 0.48
            elif self.state == "silenciado":
                energy *= 0.56
            elif self.state == "error" and index in (2, 5):
                energy *= 0.45
            nodes.append(
                {
                    "x": x,
                    "y": y,
                    "radius": (2.3 + seed.weight * 2.1) * (0.72 + seed.depth * 0.36),
                    "energy": max(0.18, energy),
                    "depth": seed.depth,
                    "color": _mix_color(accent, PALE_WHITE, 0.14 + seed.depth * 0.16),
                }
            )
        return nodes

    def _paint_rings(
        self,
        painter: QPainter,
        rect: QRectF,
        nodes: list[dict],
        style: OrbStyle,
        accent: QColor,
    ) -> None:
        if not style.rings:
            return
        center = QPointF(
            sum(node["x"] for node in nodes) / len(nodes),
            sum(node["y"] for node in nodes) / len(nodes),
        )
        base = min(rect.width(), rect.height()) * (0.24 + self._audio_level * 0.035)
        phase = (self._state_elapsed * 0.38) % 1.0
        painter.setBrush(Qt.BrushStyle.NoBrush)
        for index in range(3):
            radius = base * (0.72 + index * 0.19 + phase * 0.12)
            painter.setPen(QPen(_alpha(accent, 0.25 - index * 0.055), 1.1 - index * 0.16))
            painter.drawEllipse(center, radius, radius * 0.58)

    def _paint_connections(
        self,
        painter: QPainter,
        nodes: list[dict],
        style: OrbStyle,
        accent: QColor,
    ) -> None:
        count = max(1, round(len(self._edge_order) * style.connection_density))
        for index, (start_index, end_index) in enumerate(self._edge_order[:count]):
            if self.state == "error" and index == 2:
                continue
            start = nodes[start_index]
            end = nodes[end_index]
            progress = 1.0
            if self.state in {"pensando", "ejecutando"}:
                progress = _ease_out_cubic((self._state_elapsed * 2.0 - index * 0.09) % 1.25)
            end_x = start["x"] + (end["x"] - start["x"]) * progress
            end_y = start["y"] + (end["y"] - start["y"]) * progress
            wave = 0.5 + math.sin(self._phase * 0.62 + index * 1.7) * 0.5
            alpha = (0.28 + style.connection_density * 0.45) * (0.72 + wave * 0.28)
            width = 0.62 + style.connection_density * 0.5
            line_start = QPointF(start["x"], start["y"])
            line_end = QPointF(end_x, end_y)
            painter.setPen(QPen(_alpha(accent, alpha * 0.15), width + 2.2, Qt.PenStyle.SolidLine, Qt.PenCapStyle.RoundCap))
            painter.drawLine(line_start, line_end)
            painter.setPen(QPen(_alpha(accent, alpha), width, Qt.PenStyle.SolidLine, Qt.PenCapStyle.RoundCap))
            painter.drawLine(line_start, line_end)

    def _paint_particles(
        self,
        painter: QPainter,
        rect: QRectF,
        nodes: list[dict],
        style: OrbStyle,
        accent: QColor,
    ) -> None:
        count = round(len(self._secondary) * style.particle_ratio)
        shortest = min(rect.width(), rect.height())
        for seed in sorted(self._secondary[:count], key=lambda item: item.depth):
            parent = nodes[seed.parent]
            angle = seed.angle + self._phase * seed.speed
            travel = shortest * seed.radius
            x = parent["x"] + math.cos(angle) * travel
            y = parent["y"] + math.sin(angle) * travel * seed.eccentricity
            flicker = 0.52 + math.sin(self._phase * 0.9 + seed.flicker_phase) * 0.22
            opacity = max(0.12, flicker) * (0.5 + seed.depth * 0.5)
            color = _mix_color(accent, PALE_WHITE, 0.52 + seed.depth * 0.35)
            radius = 0.55 + seed.depth * 0.82
            painter.setPen(Qt.PenStyle.NoPen)
            painter.setBrush(_alpha(color, opacity * 0.20))
            painter.drawEllipse(QPointF(x, y), radius * 1.75, radius * 1.75)
            painter.setBrush(_alpha(color, opacity))
            painter.drawEllipse(QPointF(x, y), radius, radius)

    def _paint_nodes(self, painter: QPainter, nodes: list[dict], style: OrbStyle) -> None:
        for node in sorted(nodes, key=lambda item: item["depth"]):
            painter.setPen(Qt.PenStyle.NoPen)
            for layer in (2, 1):
                radius = node["radius"] + layer * (2.7 + node["depth"] * 1.6)
                painter.setBrush(_alpha(node["color"], node["energy"] * style.glow * 0.105 / layer))
                painter.drawEllipse(QPointF(node["x"], node["y"]), radius, radius)

            gradient = QRadialGradient(
                QPointF(node["x"] - node["radius"] * 0.22, node["y"] - node["radius"] * 0.22),
                node["radius"] * 1.45,
            )
            gradient.setColorAt(0.0, _alpha(QColor("#FFFFFF"), min(1.0, 0.97 * node["energy"])))
            gradient.setColorAt(0.28, _alpha(node["color"], min(1.0, node["energy"])))
            gradient.setColorAt(1.0, _alpha(node["color"], 0.08))
            painter.setBrush(gradient)
            painter.drawEllipse(QPointF(node["x"], node["y"]), node["radius"], node["radius"])

    def _paint_hud(self, painter: QPainter, style: OrbStyle, accent: QColor) -> None:
        title_font = QFont(self._font_family)
        title_font.setPixelSize(8)
        title_font.setLetterSpacing(QFont.SpacingType.AbsoluteSpacing, 1.7)
        painter.setFont(title_font)
        painter.setPen(QColor(230, 233, 255, 205))
        painter.drawText(QRectF(14.0, 8.0, 150.0, 15.0), "AESTER PRESENCE")

        state_font = QFont(self._font_family)
        state_font.setPixelSize(8)
        state_font.setBold(True)
        state_font.setLetterSpacing(QFont.SpacingType.AbsoluteSpacing, 1.15)
        painter.setFont(state_font)
        painter.setPen(_alpha(accent, 0.92))
        painter.drawText(
            QRectF(14.0, self.height() - 31.0, 154.0, 18.0),
            Qt.AlignmentFlag.AlignVCenter,
            style.label,
        )
        painter.setPen(QPen(_alpha(accent, 0.16), 1.0))
        painter.drawLine(14, self.height() - 38, self.width() - 14, self.height() - 38)

        if self.microphone_active:
            painter.setPen(Qt.PenStyle.NoPen)
            painter.setBrush(QColor("#FF6B6B"))
            painter.drawEllipse(QPointF(self.width() - 17.0, 14.0), 3.0, 3.0)

    def _paint_microphone(self, painter: QPainter) -> None:
        button = self.microphone_button_rect
        fill = QColor("#35101A" if self.microphone_muted else "#10162B")
        border = QColor("#FF6B6B" if self.microphone_muted else "#00E6FF")
        painter.setBrush(_alpha(fill, 0.96))
        painter.setPen(QPen(_alpha(border, 0.82), 1.2))
        painter.drawEllipse(button)
        cx, cy = button.center().x(), button.center().y()
        painter.setBrush(Qt.BrushStyle.NoBrush)
        painter.setPen(QPen(QColor("#FFFFFF"), 1.55, Qt.PenStyle.SolidLine, Qt.PenCapStyle.RoundCap))
        painter.drawRoundedRect(QRect(cx - 3, cy - 6, 6, 10), 3, 3)
        painter.drawArc(QRect(cx - 6, cy - 3, 12, 11), 180 * 16, 180 * 16)
        painter.drawLine(cx, cy + 6, cx, cy + 8)
        painter.drawLine(cx - 3, cy + 8, cx + 3, cy + 8)
        if self.microphone_muted:
            painter.setPen(QPen(QColor("#FFFFFF"), 1.9, Qt.PenStyle.SolidLine, Qt.PenCapStyle.RoundCap))
            painter.drawLine(button.left() + 6, button.bottom() - 6, button.right() - 6, button.top() + 6)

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
            screen = QApplication.screenAt(saved) or QApplication.primaryScreen()
            if not screen:
                self.move(saved)
                return
            area = screen.availableGeometry()
            self.move(
                QPoint(
                    max(area.left(), min(saved.x(), area.right() - self.width() + 1)),
                    max(area.top(), min(saved.y(), area.bottom() - self.height() + 1)),
                )
            )
            return
        screen = QApplication.primaryScreen()
        if screen:
            area = screen.availableGeometry()
            self.move(area.right() - self.width() - 28, area.bottom() - self.height() - 28)

    def _save_position(self) -> None:
        self._settings.setValue("orb_position", self.pos())
        self._settings.sync()
