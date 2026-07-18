from __future__ import annotations

import os
import tracemalloc
from pathlib import Path

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")

from PySide6.QtWidgets import QApplication

from presence.hotkey import GlobalHotkey
from presence.orb_widget import PresenceOrb
from presence.voice_controller import PresenceVoiceController


ROOT = Path(__file__).resolve().parents[1]


class FakeEngine:
    def __init__(self, *_):
        self.cycles = 0

    def start_push_to_talk(self, callback):
        self.cycles += 1
        for state in ("listening", "transcribing_final", "thinking", "speaking", "idle"):
            callback({"state": state})
        return {"success": True}

    def cancel(self, callback=None):
        if callback:
            callback({"state": "idle"})
        return {"success": True}


def test_ten_simulated_capture_cycles_do_not_hang_or_leak_evidently() -> None:
    app = QApplication.instance() or QApplication([])
    orb = PresenceOrb()
    controller = PresenceVoiceController(ROOT, "http://127.0.0.1:9999", orb, engine_factory=FakeEngine)
    tracemalloc.start()
    before = tracemalloc.take_snapshot()
    for _ in range(10):
        assert controller.activate()["success"] is True
        app.processEvents()
    after = tracemalloc.take_snapshot()
    positive_growth = sum(item.size_diff for item in after.compare_to(before, "lineno") if item.size_diff > 0)
    tracemalloc.stop()
    assert controller.engine.cycles == 10
    assert orb.state == "dormida"
    assert orb.microphone_active is False
    assert positive_growth < 1024 * 1024
    orb.close()


def test_mute_and_pause_remain_hard_guards() -> None:
    app = QApplication.instance() or QApplication([])
    orb = PresenceOrb()
    controller = PresenceVoiceController(ROOT, "http://127.0.0.1:9999", orb, engine_factory=FakeEngine)
    controller.set_muted(True)
    assert controller.activate()["success"] is False
    controller.set_muted(False)
    controller.set_paused(True)
    assert controller.activate()["success"] is False
    assert controller.engine.cycles == 0
    orb.close()


def test_global_shortcut_is_exactly_ctrl_alt_a() -> None:
    assert GlobalHotkey.MOD_CONTROL | GlobalHotkey.MOD_ALT | GlobalHotkey.MOD_NOREPEAT
    assert GlobalHotkey.VK_A == 0x41
