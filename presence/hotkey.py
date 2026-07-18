from __future__ import annotations

import ctypes
import ctypes.wintypes
import os
import threading

from PySide6.QtCore import QObject, Signal


class GlobalHotkey(QObject):
    """Un único RegisterHotKey configurable; no instala hooks de teclado."""

    activated = Signal()
    HOTKEY_ID = 0xAE57
    MOD_ALT = 0x0001
    MOD_CONTROL = 0x0002
    MOD_NOREPEAT = 0x4000
    VK_A = 0x41
    VK_M = 0x4D
    MUTE_HOTKEY_ID = 0xAE58
    WM_HOTKEY = 0x0312
    WM_QUIT = 0x0012

    def __init__(
        self,
        logger=None,
        *,
        virtual_key: int = VK_A,
        hotkey_id: int = HOTKEY_ID,
        shortcut: str = "Ctrl+Alt+A",
    ) -> None:
        super().__init__()
        self.logger = logger
        self.virtual_key = int(virtual_key)
        self.hotkey_id = int(hotkey_id)
        self.shortcut = str(shortcut)
        self._thread: threading.Thread | None = None
        self._thread_id = 0
        self._ready = threading.Event()
        self._registered = False

    def start(self, timeout: float = 2.0) -> bool:
        if os.name != "nt":
            if self.logger:
                self.logger.warning("hotkey.unsupported platform=%s", os.name)
            return False
        if self._thread and self._thread.is_alive():
            return self._registered
        self._ready.clear()
        self._thread = threading.Thread(target=self._message_loop, name="aester-hotkey", daemon=True)
        self._thread.start()
        self._ready.wait(timeout)
        return self._registered

    def stop(self) -> None:
        if self._thread_id and os.name == "nt":
            ctypes.windll.user32.PostThreadMessageW(self._thread_id, self.WM_QUIT, 0, 0)
        if self._thread and self._thread.is_alive():
            self._thread.join(timeout=2.0)
        self._thread = None
        self._thread_id = 0

    def _message_loop(self) -> None:
        user32 = ctypes.windll.user32
        kernel32 = ctypes.windll.kernel32
        self._thread_id = kernel32.GetCurrentThreadId()
        modifiers = self.MOD_CONTROL | self.MOD_ALT | self.MOD_NOREPEAT
        self._registered = bool(user32.RegisterHotKey(None, self.hotkey_id, modifiers, self.virtual_key))
        if self.logger:
            self.logger.info("hotkey.registered=%s shortcut=%s", self._registered, self.shortcut)
        self._ready.set()
        if not self._registered:
            return
        message = ctypes.wintypes.MSG()
        try:
            while user32.GetMessageW(ctypes.byref(message), None, 0, 0) > 0:
                if message.message == self.WM_HOTKEY and message.wParam == self.hotkey_id:
                    self.activated.emit()
        finally:
            user32.UnregisterHotKey(None, self.hotkey_id)
            self._registered = False
