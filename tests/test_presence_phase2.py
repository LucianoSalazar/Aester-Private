from __future__ import annotations

import os

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")

from PySide6.QtCore import Qt
from PySide6.QtWidgets import QApplication

from presence.orb_widget import ORB_STYLES, PresenceOrb


def test_all_six_native_states_transition_without_error() -> None:
    app = QApplication.instance() or QApplication([])
    orb = PresenceOrb()
    observed: list[str] = []
    orb.state_changed.connect(observed.append)
    for state in ORB_STYLES:
        orb.set_state(state)
        orb.repaint()
        app.processEvents()
    assert observed == list(ORB_STYLES)[1:]
    assert orb.state == "error"
    orb.close()


def test_orb_is_native_transparent_frameless_and_focusless() -> None:
    app = QApplication.instance() or QApplication([])
    orb = PresenceOrb()
    flags = orb.windowFlags()
    assert flags & Qt.WindowType.FramelessWindowHint
    assert flags & Qt.WindowType.WindowDoesNotAcceptFocus
    assert orb.testAttribute(Qt.WidgetAttribute.WA_TranslucentBackground)
    assert orb.testAttribute(Qt.WidgetAttribute.WA_ShowWithoutActivating)
    assert orb.focusPolicy() == Qt.FocusPolicy.NoFocus
    assert "WebEngine" not in type(orb).__name__
    orb.close()
