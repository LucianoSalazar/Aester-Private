from __future__ import annotations

import ctypes
import logging
import os
import socket
import subprocess
import sys
import time
from logging.handlers import RotatingFileHandler
from pathlib import Path
from urllib.error import URLError
from urllib.request import urlopen

import psutil


BACKEND_PORT = 9999
FRONTEND_PORT = 8001
BACKEND_URL = f"http://127.0.0.1:{BACKEND_PORT}"
FRONTEND_URL = f"http://127.0.0.1:{FRONTEND_PORT}"
CREATE_NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0x08000000)
DETACHED_PROCESS = getattr(subprocess, "DETACHED_PROCESS", 0x00000008)


def build_logger(root: Path) -> logging.Logger:
    log_dir = root / "logs" / "presence"
    log_dir.mkdir(parents=True, exist_ok=True)
    logger = logging.getLogger("aester.presence")
    logger.setLevel(logging.INFO)
    if not logger.handlers:
        handler = RotatingFileHandler(
            log_dir / "aester_presence.log",
            maxBytes=5 * 1024 * 1024,
            backupCount=3,
            encoding="utf-8",
        )
        handler.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(message)s"))
        logger.addHandler(handler)
    return logger


def port_is_open(port: int, host: str = "127.0.0.1", timeout: float = 0.25) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.settimeout(timeout)
        return sock.connect_ex((host, port)) == 0


def backend_is_healthy(timeout: float = 2.0) -> bool:
    if not port_is_open(BACKEND_PORT):
        return False
    try:
        with urlopen(f"{BACKEND_URL}/api/status", timeout=timeout) as response:
            return 200 <= int(response.status) < 500
    except (OSError, URLError, TimeoutError, ValueError):
        return False


def hidden_popen(command: list[str], root: Path, logger: logging.Logger) -> subprocess.Popen:
    startupinfo = None
    if os.name == "nt":
        startupinfo = subprocess.STARTUPINFO()
        startupinfo.dwFlags |= subprocess.STARTF_USESHOWWINDOW
        startupinfo.wShowWindow = 0
    logger.info("process.start executable=%s", command[0])
    return subprocess.Popen(
        command,
        cwd=str(root),
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        creationflags=CREATE_NO_WINDOW | DETACHED_PROCESS if os.name == "nt" else 0,
        startupinfo=startupinfo,
        close_fds=True,
    )


def wait_for_port(port: int, timeout: float) -> bool:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if port_is_open(port):
            return True
        time.sleep(0.2)
    return False


class SingleInstance:
    """Mutex nombrado de Windows; el handle vive durante toda la instancia."""

    ERROR_ALREADY_EXISTS = 183

    def __init__(self, name: str = "Local\\AesterPresence") -> None:
        self.name = name
        self.handle: int | None = None
        self.already_running = False

    def acquire(self) -> bool:
        if os.name != "nt":
            return True
        kernel32 = ctypes.windll.kernel32
        kernel32.CreateMutexW.restype = ctypes.c_void_p
        self.handle = kernel32.CreateMutexW(None, False, self.name)
        if not self.handle:
            raise ctypes.WinError()
        self.already_running = kernel32.GetLastError() == self.ERROR_ALREADY_EXISTS
        return not self.already_running

    def release(self) -> None:
        if self.handle and os.name == "nt":
            ctypes.windll.kernel32.CloseHandle(ctypes.c_void_p(self.handle))
            self.handle = None

    def __enter__(self) -> "SingleInstance":
        self.acquire()
        return self

    def __exit__(self, *_: object) -> None:
        self.release()


class ProcessManager:
    def __init__(self, root: Path, logger: logging.Logger) -> None:
        self.root = root
        self.logger = logger
        self.backend: subprocess.Popen | None = None
        self.frontend: subprocess.Popen | None = None

    def ensure_backend(self) -> bool:
        if port_is_open(BACKEND_PORT):
            healthy = backend_is_healthy()
            self.logger.info("backend.available port=%s healthy=%s", BACKEND_PORT, healthy)
            return healthy
        node = "node.exe" if os.name == "nt" else "node"
        self.backend = hidden_popen(
            [node, "--env-file=.env", "server/index.js"], self.root, self.logger
        )
        ready = wait_for_port(BACKEND_PORT, 20.0)
        healthy = ready and backend_is_healthy(timeout=5.0)
        self.logger.info("backend.ready=%s healthy=%s port=%s", ready, healthy, BACKEND_PORT)
        return healthy

    def restart_backend(self) -> bool:
        process = self._owned_backend_process()
        if process is None and port_is_open(BACKEND_PORT):
            self.logger.error("backend.restart_refused reason=unverified_process port=%s", BACKEND_PORT)
            return False
        if process is not None and port_is_open(BACKEND_PORT):
            # A slow /api/status response does not prove that the single backend
            # process is dead. It can be serving a UI request that Presence
            # cannot observe through its own voice-state busy gate.
            self.logger.warning(
                "backend.restart_deferred reason=port_still_listening pid=%s port=%s",
                process.pid,
                BACKEND_PORT,
            )
            return False
        if process is not None:
            self.logger.warning("backend.restart pid=%s", process.pid)
            try:
                process.terminate()
                process.wait(timeout=5.0)
            except psutil.TimeoutExpired:
                process.kill()
                process.wait(timeout=3.0)
            except (psutil.Error, OSError) as exc:
                self.logger.error("backend.stop_failed pid=%s error=%s", process.pid, str(exc)[:120])
                return False
            wait_for_port_close(BACKEND_PORT, 5.0)
        self.backend = None
        return self.ensure_backend()

    def _owned_backend_process(self) -> psutil.Process | None:
        if self.backend and self.backend.poll() is None:
            try:
                return psutil.Process(self.backend.pid)
            except (psutil.Error, OSError):
                pass
        for process in psutil.process_iter(["pid", "cmdline", "cwd"]):
            try:
                command = " ".join(process.info.get("cmdline") or []).replace("\\", "/").lower()
                cwd = Path(process.info.get("cwd") or "").resolve()
                if "server/index.js" not in command or cwd != self.root.resolve():
                    continue
                for connection in process.net_connections(kind="inet"):
                    if connection.laddr and connection.laddr.port == BACKEND_PORT:
                        return process
            except (psutil.Error, OSError, ValueError):
                continue
        return None

    def ensure_frontend(self) -> bool:
        if port_is_open(FRONTEND_PORT):
            self.logger.info("frontend.available port=%s", FRONTEND_PORT)
            return True
        npx = "npx.cmd" if os.name == "nt" else "npx"
        self.frontend = hidden_popen(
            [npx, "vite", "--port", str(FRONTEND_PORT), "--host", "127.0.0.1"],
            self.root,
            self.logger,
        )
        ready = wait_for_port(FRONTEND_PORT, 20.0)
        self.logger.info("frontend.ready=%s port=%s", ready, FRONTEND_PORT)
        return ready

    def start_all(self) -> tuple[bool, bool]:
        return self.ensure_backend(), self.ensure_frontend()

    def stop_owned(self) -> None:
        for process in (self.frontend, self.backend):
            if process and process.poll() is None:
                try:
                    process.terminate()
                except OSError:
                    pass


def wait_for_port_close(port: int, timeout: float) -> bool:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if not port_is_open(port):
            return True
        time.sleep(0.1)
    return not port_is_open(port)
