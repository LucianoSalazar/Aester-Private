import time

from PySide6.QtCore import QCoreApplication

from desktop_app.pomodoro import PomodoroPhase, PomodoroTimer


def pump_events_until(app, predicate, timeout=1.0):
    deadline = time.monotonic() + timeout
    while not predicate() and time.monotonic() < deadline:
        app.processEvents()
        time.sleep(0.001)
    app.processEvents()


def test_pomodoro_qtimer_ticks_and_finishes():
    app = QCoreApplication.instance() or QCoreApplication([])
    timer = PomodoroTimer(work_seconds=3, break_seconds=2, tick_interval_ms=5)
    ticks = []
    finished = []
    timer.tick.connect(lambda remaining, phase: ticks.append((remaining, phase)))
    timer.finished.connect(finished.append)

    timer.start_work()
    pump_events_until(app, lambda: bool(finished))

    assert ticks == [(3, "work"), (2, "work"), (1, "work"), (0, "work")]
    assert finished == ["work"]
    assert timer.phase is PomodoroPhase.WORK
    assert not timer.is_running


def test_pomodoro_pause_resume_and_reset():
    app = QCoreApplication.instance() or QCoreApplication([])
    timer = PomodoroTimer(work_seconds=4, break_seconds=2, tick_interval_ms=20)

    timer.start_work()
    timer.pause()
    paused_at = timer.remaining_seconds
    pump_events_until(app, lambda: False, timeout=0.05)
    assert timer.remaining_seconds == paused_at
    assert timer.is_paused

    timer.resume()
    pump_events_until(app, lambda: timer.remaining_seconds < paused_at)
    assert timer.remaining_seconds < paused_at

    timer.reset()
    assert timer.phase is PomodoroPhase.IDLE
    assert timer.remaining_seconds == 4
    assert not timer.is_running
