from __future__ import annotations

import logging
import subprocess
from pathlib import Path
from unittest.mock import patch

from presence.runtime import CREATE_NO_WINDOW, DETACHED_PROCESS, SingleInstance, hidden_popen


ROOT = Path(__file__).resolve().parents[1]


def test_named_mutex_rejects_second_instance() -> None:
    first = SingleInstance("Local\\AesterPresencePytest")
    second = SingleInstance("Local\\AesterPresencePytest")
    assert first.acquire() is True
    try:
        assert second.acquire() is False
    finally:
        second.release()
        first.release()


def test_hidden_process_flags_are_mandatory_on_windows() -> None:
    logger = logging.getLogger("presence-test")
    with patch("presence.runtime.subprocess.Popen") as popen:
        hidden_popen(["node.exe", "server/index.js"], ROOT, logger)
    kwargs = popen.call_args.kwargs
    assert kwargs["creationflags"] & CREATE_NO_WINDOW
    assert kwargs["creationflags"] & DETACHED_PROCESS
    assert kwargs["stdout"] is subprocess.DEVNULL
    assert kwargs["stderr"] is subprocess.DEVNULL


def test_frontend_constant_never_points_to_backend() -> None:
    from presence.runtime import BACKEND_PORT, FRONTEND_PORT, FRONTEND_URL

    assert FRONTEND_PORT == 8001
    assert BACKEND_PORT == 9999
    assert ":8001" in FRONTEND_URL
    assert ":9999" not in FRONTEND_URL
