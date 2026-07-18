from __future__ import annotations

import logging

from presence.watchdog import BackendWatchdog
from presence.runtime import BACKEND_PORT, FRONTEND_PORT, ProcessManager


def test_watchdog_does_nothing_while_backend_is_healthy() -> None:
    restarts = []
    watchdog = BackendWatchdog(
        check_fn=lambda: True,
        restart_fn=lambda: restarts.append(True) or True,
        interval_seconds=30,
    )
    assert watchdog.check_once() is True
    assert watchdog.checks == 1
    assert watchdog.restarts == 0
    assert restarts == []


def test_watchdog_recovers_with_bounded_backoff_attempts() -> None:
    restart_results = iter([False, True])
    watchdog = BackendWatchdog(
        check_fn=lambda: False,
        restart_fn=lambda: next(restart_results),
        interval_seconds=30,
        max_retries=5,
        base_backoff_seconds=2,
    )
    assert watchdog.check_once() is False
    assert watchdog.attempts == 1
    assert watchdog.check_once() is True
    assert watchdog.attempts == 0
    assert watchdog.restarts == 2


def test_watchdog_stops_retrying_after_configured_ceiling() -> None:
    watchdog = BackendWatchdog(
        check_fn=lambda: False,
        restart_fn=lambda: False,
        interval_seconds=30,
        max_retries=2,
        base_backoff_seconds=2,
    )
    assert watchdog.check_once() is False
    assert watchdog.check_once() is False
    assert watchdog.check_once() is False
    assert watchdog.attempts == 3
    assert watchdog.restarts == 2


def test_watchdog_ports_preserve_ui_api_boundary() -> None:
    assert BACKEND_PORT == 9999
    assert FRONTEND_PORT == 8001
    assert BACKEND_PORT != FRONTEND_PORT


def test_process_manager_does_not_kill_a_backend_that_is_still_listening(
    monkeypatch, tmp_path
) -> None:
    terminated = []

    class LiveBackend:
        pid = 4242

        def terminate(self) -> None:
            terminated.append(True)

    manager = ProcessManager(tmp_path, logging.getLogger("presence-watchdog-test"))
    monkeypatch.setattr(manager, "_owned_backend_process", lambda: LiveBackend())
    monkeypatch.setattr("presence.runtime.port_is_open", lambda *_args, **_kwargs: True)

    assert manager.restart_backend() is False
    assert terminated == []


def test_watchdog_defers_restart_during_legitimate_busy_turn() -> None:
    restarts = []
    watchdog = BackendWatchdog(
        check_fn=lambda: False,
        restart_fn=lambda: restarts.append(True) or True,
        busy_fn=lambda: True,
        restart_cooldown_seconds=60,
    )
    assert watchdog.check_once() is True
    assert watchdog.attempts == 0
    assert watchdog.restarts == 0
    assert restarts == []


def test_watchdog_cooldown_prevents_restart_storm_after_recovery() -> None:
    restarts = []
    watchdog = BackendWatchdog(
        check_fn=lambda: False,
        restart_fn=lambda: restarts.append(True) or True,
        restart_cooldown_seconds=60,
        max_retries=5,
    )
    assert watchdog.check_once() is True
    assert watchdog.check_once() is False
    assert watchdog.restarts == 1
    assert restarts == [True]
