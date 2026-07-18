"""Desktop-companion window and conservative spatial movement controller."""

from __future__ import annotations

import ctypes
import math
import random
import sys
import time
from ctypes import wintypes

from PySide6.QtCore import QEasingCurve, QPoint, QPointF, QRect, QSettings, Qt, QTimer, QVariantAnimation, Signal
from PySide6.QtGui import QAction, QCursor, QMouseEvent
from PySide6.QtWidgets import QApplication, QMenu

from .model import PerformanceMode
from .widget import ConstellationWidget


def foreground_window_rect() -> QRect | None:
    """Return the Windows foreground-window rectangle without installing hooks."""
    if sys.platform != "win32":
        return None
    try:
        user32 = ctypes.windll.user32
        handle = user32.GetForegroundWindow()
        if not handle:
            return None
        rect = wintypes.RECT()
        if not user32.GetWindowRect(handle, ctypes.byref(rect)):
            return None
        return QRect(rect.left, rect.top, rect.right - rect.left, rect.bottom - rect.top)
    except (AttributeError, OSError):
        return None


class SafeZonePlanner:
    """Find quiet edge anchors while respecting taskbars and reserved rectangles."""

    def __init__(self) -> None:
        self.reserved: list[QRect] = []

    def set_reserved_rects(self, rects: list[QRect]) -> None:
        self.reserved = [QRect(rect) for rect in rects]

    def candidates(self, width: int, height: int) -> list[QPoint]:
        points: list[QPoint] = []
        margin = 20
        for screen in QApplication.screens():
            area = screen.availableGeometry()
            left = area.left() + margin
            right = area.right() - width - margin
            top = area.top() + margin
            bottom = area.bottom() - height - margin
            center_x = area.center().x() - width // 2
            center_y = area.center().y() - height // 2
            points.extend(
                [
                    QPoint(left, top),
                    QPoint(right, top),
                    QPoint(left, bottom),
                    QPoint(right, bottom),
                    QPoint(left, center_y),
                    QPoint(right, center_y),
                    QPoint(center_x, top),
                    QPoint(center_x, bottom),
                ]
            )
        return points

    def choose(self, current: QPoint, width: int, height: int, preferred: QPoint | None = None) -> QPoint:
        candidates = self.candidates(width, height)
        if not candidates:
            return current
        cursor = QCursor.pos()
        foreground = foreground_window_rect()
        avoid = [rect.adjusted(-24, -24, 24, 24) for rect in self.reserved]
        if foreground:
            avoid.append(foreground.adjusted(-16, -16, 16, 16))

        def score(point: QPoint) -> float:
            rect = QRect(point, self._size(width, height))
            overlap = sum(rect.intersected(zone).width() * rect.intersected(zone).height() for zone in avoid)
            cursor_distance = math.hypot(point.x() - cursor.x(), point.y() - cursor.y())
            travel = math.hypot(point.x() - current.x(), point.y() - current.y())
            preference = 0.0 if preferred is None else math.hypot(point.x() - preferred.x(), point.y() - preferred.y())
            return overlap * 40.0 - cursor_distance * 0.35 + travel * 0.12 + preference * 0.20

        return min(candidates, key=score)

    @staticmethod
    def _size(width: int, height: int):
        from PySide6.QtCore import QSize

        return QSize(width, height)


class DesktopMotionController:
    """Move a companion at <=40 px/s using curved, interruption-safe paths."""

    def __init__(self, window: "FloatingPresenceWindow", seed: int = 318) -> None:
        self.window = window
        self.planner = SafeZonePlanner()
        self._rng = random.Random(seed)
        self._typing_active = False
        self._video_active = False
        self._manual_fullscreen = False
        self._reduced_motion = False
        self._preferred: QPoint | None = None
        self._animation = QVariantAnimation(window)
        self._animation.setStartValue(0.0)
        self._animation.setEndValue(1.0)
        self._animation.valueChanged.connect(self._animate_value)
        self._animation.setEasingCurve(QEasingCurve.Type.InOutSine)
        self._path: tuple[QPointF, QPointF, QPointF] | None = None

        self._wander_timer = QTimer(window)
        self._wander_timer.setSingleShot(True)
        self._wander_timer.timeout.connect(self.move_spontaneously)
        self._cursor_timer = QTimer(window)
        self._cursor_timer.timeout.connect(self._maintain_cursor_margin)

    @property
    def blocked(self) -> bool:
        return self._typing_active or self._video_active or self._manual_fullscreen or self._foreground_fullscreen()

    def start(self) -> None:
        self._cursor_timer.start(900)
        self._schedule_wander()

    def stop(self) -> None:
        self._animation.stop()
        self._wander_timer.stop()
        self._cursor_timer.stop()

    def set_environment_context(
        self,
        *,
        typing_active: bool | None = None,
        video_active: bool | None = None,
        fullscreen: bool | None = None,
    ) -> None:
        if typing_active is not None:
            self._typing_active = bool(typing_active)
        if video_active is not None:
            self._video_active = bool(video_active)
        if fullscreen is not None:
            self._manual_fullscreen = bool(fullscreen)
        if self.blocked:
            self._animation.stop()

    def set_reduced_motion(self, enabled: bool) -> None:
        self._reduced_motion = bool(enabled)
        if enabled:
            self._animation.stop()
            self._wander_timer.stop()
        else:
            self._schedule_wander()

    def set_preferred_position(self, point: QPoint | None) -> None:
        self._preferred = QPoint(point) if point is not None else None

    def move_spontaneously(self) -> None:
        if self.window.isVisible() and not self.blocked and not self._reduced_motion:
            target = self.planner.choose(self.window.pos(), self.window.width(), self.window.height(), self._preferred)
            if (target - self.window.pos()).manhattanLength() > 24:
                self.animate_to(target)
        self._schedule_wander()

    def move_to_rest_zone(self) -> None:
        """Return along a curve to the learned zone, or the quietest safe anchor."""
        target = self._preferred or self.planner.choose(
            self.window.pos(), self.window.width(), self.window.height()
        )
        self.animate_to(target)

    def animate_to(self, target: QPoint) -> None:
        if self.blocked or self._reduced_motion:
            return
        start = QPointF(self.window.pos())
        end = QPointF(target)
        dx, dy = end.x() - start.x(), end.y() - start.y()
        distance = max(1.0, math.hypot(dx, dy))
        perpendicular = QPointF(-dy / distance, dx / distance)
        bend = min(120.0, max(28.0, distance * 0.18)) * (-1 if self._rng.random() < 0.5 else 1)
        control = QPointF((start.x() + end.x()) * 0.5, (start.y() + end.y()) * 0.5) + perpendicular * bend
        self._path = (start, control, end)
        self._animation.stop()
        # InOutSine peaks above the average velocity; 22 px/s average keeps the
        # instantaneous curved-path velocity at or below the ~40 px/s ceiling.
        self._animation.setDuration(max(900, min(60_000, round(distance / 22.0 * 1000))))
        self._animation.start()

    def _animate_value(self, value) -> None:
        if self._path is None or self.blocked:
            self._animation.stop()
            return
        t = float(value)
        start, control, end = self._path
        inverse = 1.0 - t
        point = start * (inverse * inverse) + control * (2.0 * inverse * t) + end * (t * t)
        self.window.move(point.toPoint())

    def _maintain_cursor_margin(self) -> None:
        if not self.window.isVisible() or self.blocked or self._reduced_motion or self.window.underMouse():
            return
        cursor = QCursor.pos()
        center = self.window.frameGeometry().center()
        distance = math.hypot(cursor.x() - center.x(), cursor.y() - center.y())
        if distance >= 80.0:
            return
        dx, dy = center.x() - cursor.x(), center.y() - cursor.y()
        if distance < 1.0:
            dx, dy, distance = 1.0, 0.0, 1.0
        target = QPoint(round(center.x() + dx / distance * 92 - self.window.width() / 2), round(center.y() + dy / distance * 92 - self.window.height() / 2))
        self.animate_to(self._clamp_to_available(target))

    def _clamp_to_available(self, point: QPoint) -> QPoint:
        screen = QApplication.screenAt(point) or QApplication.primaryScreen()
        if not screen:
            return point
        area = screen.availableGeometry()
        return QPoint(
            max(area.left(), min(point.x(), area.right() - self.window.width())),
            max(area.top(), min(point.y(), area.bottom() - self.window.height())),
        )

    def _foreground_fullscreen(self) -> bool:
        rect = foreground_window_rect()
        if rect is None:
            return False
        screen = QApplication.screenAt(rect.center())
        if not screen:
            return False
        geometry = screen.geometry()
        return rect.width() >= geometry.width() * 0.97 and rect.height() >= geometry.height() * 0.94

    def _schedule_wander(self) -> None:
        if not self._reduced_motion:
            self._wander_timer.start(self._rng.randint(45_000, 90_000))


class FloatingPresenceWindow(ConstellationWidget):
    """Small draggable presence with only the interactions approved by the brief."""

    activated = Signal()
    listen_requested = Signal()
    mute_toggled = Signal(bool)
    sleep_requested = Signal()
    settings_requested = Signal()

    def __init__(self) -> None:
        super().__init__(mode=PerformanceMode.BALANCED, transparent=True, show_hud=False)
        self.setObjectName("aesterConstellationCompanion")
        self.setFixedSize(96, 82)
        self.setWindowFlags(
            Qt.WindowType.FramelessWindowHint
            | Qt.WindowType.Tool
            | Qt.WindowType.WindowStaysOnTopHint
            | Qt.WindowType.WindowDoesNotAcceptFocus
        )
        self.setAttribute(Qt.WidgetAttribute.WA_ShowWithoutActivating, True)
        self.setToolTip("Aester Presence — doble clic para escuchar")
        self._settings = QSettings("Aester", "ConstellationPrototype")
        self._drag_origin: QPoint | None = None
        self._window_origin: QPoint | None = None
        self._did_drag = False
        self._double_clicked = False
        self._muted = False
        self._drag_history: list[QPoint] = []
        self._single_click = QTimer(self)
        self._single_click.setSingleShot(True)
        self._single_click.timeout.connect(self.activated.emit)
        self.motion = DesktopMotionController(self)
        self._restore_position()

    def set_size_mode(self, mode: str) -> None:
        if mode == "tray":
            self.setFixedSize(24, 24)
            self.set_mode(PerformanceMode.LOW_POWER)
        elif mode == "companion":
            self.setFixedSize(96, 82)
            if self.engine.mode == PerformanceMode.LOW_POWER:
                self.set_mode(PerformanceMode.BALANCED)
        else:
            raise ValueError(f"Tamaño desconocido: {mode}")

    def set_mode(self, mode: PerformanceMode | str) -> None:
        super().set_mode(mode)
        if hasattr(self, "motion"):
            self.motion.set_reduced_motion(self.engine.mode == PerformanceMode.REDUCED_MOTION)

    def set_state(self, state: str) -> None:
        super().set_state(state)
        if hasattr(self, "motion") and state == "retirada":
            QTimer.singleShot(30, self.motion.move_to_rest_zone)

    def showEvent(self, event) -> None:
        super().showEvent(event)
        self.motion.start()

    def hideEvent(self, event) -> None:
        self.motion.stop()
        super().hideEvent(event)

    def mousePressEvent(self, event: QMouseEvent) -> None:
        if event.button() == Qt.MouseButton.LeftButton:
            self.motion.stop()
            self._drag_origin = event.globalPosition().toPoint()
            self._window_origin = self.pos()
            self._did_drag = False
            event.accept()
            return
        if event.button() == Qt.MouseButton.RightButton:
            self._show_context_menu(event.globalPosition().toPoint())
            event.accept()
            return
        super().mousePressEvent(event)

    def mouseMoveEvent(self, event: QMouseEvent) -> None:
        if self._drag_origin is not None and self._window_origin is not None:
            delta = event.globalPosition().toPoint() - self._drag_origin
            if delta.manhattanLength() >= QApplication.startDragDistance():
                self._did_drag = True
            self.move(self._window_origin + delta)
            event.accept()
            return
        super().mouseMoveEvent(event)

    def mouseReleaseEvent(self, event: QMouseEvent) -> None:
        if event.button() != Qt.MouseButton.LeftButton or self._drag_origin is None:
            super().mouseReleaseEvent(event)
            return
        if self._did_drag:
            self._save_position_and_learn()
        elif not self._double_clicked:
            self._single_click.start(QApplication.doubleClickInterval())
        self._double_clicked = False
        self._drag_origin = None
        self._window_origin = None
        self.motion.start()
        event.accept()

    def mouseDoubleClickEvent(self, event: QMouseEvent) -> None:
        if event.button() == Qt.MouseButton.LeftButton:
            self._single_click.stop()
            self._double_clicked = True
            self.set_state("escuchando")
            self.listen_requested.emit()
            event.accept()
            return
        super().mouseDoubleClickEvent(event)

    def _show_context_menu(self, position: QPoint) -> None:
        menu = QMenu()
        mute = QAction("Activar sonido" if self._muted else "Silenciar", menu)
        sleep = QAction("Dormir", menu)
        settings = QAction("Abrir ajustes", menu)
        mute.triggered.connect(self._toggle_muted)
        sleep.triggered.connect(self._sleep)
        settings.triggered.connect(self.settings_requested.emit)
        menu.addAction(mute)
        menu.addAction(sleep)
        menu.addSeparator()
        menu.addAction(settings)
        menu.exec(position)

    def _toggle_muted(self) -> None:
        self._muted = not self._muted
        self.set_state("silenciada" if self._muted else "reposo")
        self.mute_toggled.emit(self._muted)

    def _sleep(self) -> None:
        self.set_state("dormida")
        self.sleep_requested.emit()

    def _restore_position(self) -> None:
        saved = self._settings.value("companion_position")
        preferred = self._settings.value("preferred_position")
        if isinstance(preferred, QPoint):
            self.motion.set_preferred_position(preferred)
        if isinstance(saved, QPoint):
            self.move(saved)
            return
        screen = QApplication.primaryScreen()
        if screen:
            area = screen.availableGeometry()
            self.move(area.right() - self.width() - 24, area.bottom() - self.height() - 24)

    def _save_position_and_learn(self) -> None:
        position = self.pos()
        self._settings.setValue("companion_position", position)
        self._drag_history.append(position)
        self._drag_history = self._drag_history[-2:]
        if len(self._drag_history) == 2 and (self._drag_history[0] - self._drag_history[1]).manhattanLength() < 180:
            self._settings.setValue("preferred_position", position)
            self.motion.set_preferred_position(position)
        self._settings.sync()
