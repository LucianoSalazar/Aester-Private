from __future__ import annotations

import os
import unittest

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")

from PySide6.QtCore import QPoint
from PySide6.QtWidgets import QApplication

from constellation.desktop import FloatingPresenceWindow, SafeZonePlanner
from constellation.widget import ConstellationWidget


APP = QApplication.instance() or QApplication([])


class WidgetTests(unittest.TestCase):
    def test_every_state_renders_at_central_size(self) -> None:
        widget = ConstellationWidget()
        widget._timer.stop()
        widget.resize(640, 420)
        widget.show()
        for state in widget.available_states:
            widget.set_state(state)
            for _ in range(18):
                widget.engine.advance(0.05)
            APP.processEvents()
            image = widget.grab()
            self.assertEqual(image.width(), 640, state)
            self.assertEqual(image.height(), 420, state)
            self.assertFalse(image.isNull(), state)
        widget.close()

    def test_companion_and_tray_sizes_render(self) -> None:
        companion = FloatingPresenceWindow()
        companion._timer.stop()
        companion.show()
        APP.processEvents()
        self.assertEqual((companion.width(), companion.height()), (96, 82))
        self.assertFalse(companion.grab().isNull())
        companion.set_size_mode("tray")
        APP.processEvents()
        self.assertEqual((companion.width(), companion.height()), (24, 24))
        self.assertFalse(companion.grab().isNull())
        companion.close()

    def test_safe_zone_planner_returns_a_candidate(self) -> None:
        planner = SafeZonePlanner()
        point = planner.choose(QPoint(0, 0), 96, 82)
        self.assertIsInstance(point, QPoint)


if __name__ == "__main__":
    unittest.main()
