"""Temporizador Pomodoro Qt reutilizable por la aplicación de escritorio."""

from __future__ import annotations

from enum import Enum

from PySide6.QtCore import QObject, QTimer, Signal


class PomodoroPhase(str, Enum):
    IDLE = "idle"
    WORK = "work"
    BREAK = "break"


class PomodoroTimer(QObject):
    """Pomodoro sin UI, con señales aptas para widgets o pruebas de humo."""

    tick = Signal(int, str)
    phase_changed = Signal(str)
    finished = Signal(str)

    def __init__(
        self,
        work_seconds: int = 25 * 60,
        break_seconds: int = 5 * 60,
        tick_interval_ms: int = 1000,
        auto_advance: bool = False,
        parent: QObject | None = None,
    ) -> None:
        super().__init__(parent)
        if work_seconds <= 0 or break_seconds <= 0:
            raise ValueError("work_seconds y break_seconds deben ser mayores que cero")
        if tick_interval_ms <= 0:
            raise ValueError("tick_interval_ms debe ser mayor que cero")

        self.work_seconds = int(work_seconds)
        self.break_seconds = int(break_seconds)
        self.auto_advance = bool(auto_advance)
        self.phase = PomodoroPhase.IDLE
        self.remaining_seconds = self.work_seconds
        self._paused = False

        self._timer = QTimer(self)
        self._timer.setInterval(int(tick_interval_ms))
        self._timer.timeout.connect(self._tick)

    @property
    def is_running(self) -> bool:
        return self._timer.isActive()

    @property
    def is_paused(self) -> bool:
        return self._paused

    def start_work(self) -> None:
        self._start_phase(PomodoroPhase.WORK, self.work_seconds)

    def start_break(self) -> None:
        self._start_phase(PomodoroPhase.BREAK, self.break_seconds)

    def pause(self) -> None:
        if self._timer.isActive():
            self._timer.stop()
            self._paused = True

    def resume(self) -> None:
        if self._paused and self.phase is not PomodoroPhase.IDLE and self.remaining_seconds > 0:
            self._paused = False
            self._timer.start()

    def reset(self) -> None:
        self._timer.stop()
        self._paused = False
        self.phase = PomodoroPhase.IDLE
        self.remaining_seconds = self.work_seconds
        self.phase_changed.emit(self.phase.value)
        self.tick.emit(self.remaining_seconds, self.phase.value)

    def _start_phase(self, phase: PomodoroPhase, seconds: int) -> None:
        self._timer.stop()
        self._paused = False
        self.phase = phase
        self.remaining_seconds = int(seconds)
        self.phase_changed.emit(self.phase.value)
        self.tick.emit(self.remaining_seconds, self.phase.value)
        self._timer.start()

    def _tick(self) -> None:
        if self.remaining_seconds <= 0:
            return

        self.remaining_seconds -= 1
        self.tick.emit(self.remaining_seconds, self.phase.value)
        if self.remaining_seconds > 0:
            return

        completed_phase = self.phase
        self._timer.stop()
        self._paused = False
        self.finished.emit(completed_phase.value)

        if self.auto_advance:
            if completed_phase is PomodoroPhase.WORK:
                self.start_break()
            else:
                self.start_work()

