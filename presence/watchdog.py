from __future__ import annotations

import os
import threading
import time
from typing import Callable

from PySide6.QtCore import QObject, Signal


class BackendWatchdog(QObject):
    backend_lost = Signal(int)
    backend_recovered = Signal(int)
    exhausted = Signal(int)

    def __init__(
        self,
        check_fn: Callable[[], bool],
        restart_fn: Callable[[], bool],
        logger=None,
        interval_seconds: float | None = None,
        max_retries: int | None = None,
        base_backoff_seconds: float | None = None,
        restart_cooldown_seconds: float | None = None,
        busy_fn: Callable[[], bool] | None = None,
    ) -> None:
        super().__init__()
        self.check_fn = check_fn
        self.restart_fn = restart_fn
        self.logger = logger
        self.interval_seconds = float(
            interval_seconds
            if interval_seconds is not None
            else os.environ.get("AESTER_WATCHDOG_INTERVAL_SECONDS", "30")
        )
        self.max_retries = int(
            max_retries if max_retries is not None else os.environ.get("AESTER_WATCHDOG_MAX_RETRIES", "5")
        )
        self.base_backoff_seconds = float(
            base_backoff_seconds
            if base_backoff_seconds is not None
            else os.environ.get("AESTER_WATCHDOG_BACKOFF_SECONDS", "2")
        )
        self.restart_cooldown_seconds = float(
            restart_cooldown_seconds
            if restart_cooldown_seconds is not None
            else os.environ.get("AESTER_WATCHDOG_RESTART_COOLDOWN_SECONDS", "60")
        )
        self.busy_fn = busy_fn
        self.attempts = 0
        self.checks = 0
        self.restarts = 0
        self._stop_event = threading.Event()
        self._thread: threading.Thread | None = None
        self._restart_lock = threading.Lock()
        self._last_recovery_at = float("-inf")

    def start(self) -> None:
        if self._thread and self._thread.is_alive():
            return
        self._stop_event.clear()
        self._thread = threading.Thread(target=self._loop, name="aester-watchdog", daemon=True)
        self._thread.start()
        if self.logger:
            self.logger.info(
                "watchdog.started interval=%s max_retries=%s backoff=%s",
                self.interval_seconds,
                self.max_retries,
                self.base_backoff_seconds,
            )

    def stop(self) -> None:
        self._stop_event.set()
        if self._thread and self._thread.is_alive():
            self._thread.join(timeout=3.0)
        self._thread = None
        if self.logger:
            self.logger.info("watchdog.stopped checks=%s restarts=%s", self.checks, self.restarts)

    def check_once(self) -> bool:
        self.checks += 1
        if self.check_fn():
            if self.attempts and self.logger:
                self.logger.info("watchdog.backend_stable previous_attempts=%s", self.attempts)
            self.attempts = 0
            return True

        if self.busy_fn and self.busy_fn():
            self.attempts = 0
            if self.logger:
                self.logger.info("watchdog.restart_deferred reason=legitimate_busy_turn")
            return True

        self.attempts += 1
        self.backend_lost.emit(self.attempts)
        if self.logger:
            self.logger.warning("watchdog.backend_lost attempt=%s/%s", self.attempts, self.max_retries)
        if self.attempts > self.max_retries:
            self.exhausted.emit(self.attempts)
            if self.logger:
                self.logger.error("watchdog.exhausted attempts=%s", self.attempts)
            return False

        cooldown_remaining = self.restart_cooldown_seconds - (time.monotonic() - self._last_recovery_at)
        if cooldown_remaining > 0:
            if self.logger:
                self.logger.warning("watchdog.restart_deferred reason=cooldown remaining=%.2f", cooldown_remaining)
            return False

        if not self._restart_lock.acquire(blocking=False):
            if self.logger:
                self.logger.warning("watchdog.restart_deferred reason=restart_in_progress")
            return False
        try:
            recovered = bool(self.restart_fn())
            self.restarts += 1
        finally:
            self._restart_lock.release()
        if recovered:
            self._last_recovery_at = time.monotonic()
            attempts = self.attempts
            self.attempts = 0
            self.backend_recovered.emit(attempts)
            if self.logger:
                self.logger.info("watchdog.backend_recovered attempt=%s", attempts)
            return True
        return False

    def _loop(self) -> None:
        while not self._stop_event.wait(self.interval_seconds):
            recovered = self.check_once()
            if recovered:
                continue
            if self.attempts > self.max_retries:
                break
            backoff = min(60.0, self.base_backoff_seconds * (2 ** max(0, self.attempts - 1)))
            if self.logger:
                self.logger.info("watchdog.backoff seconds=%.2f", backoff)
            if self._stop_event.wait(backoff):
                break
