from __future__ import annotations

import os

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")

from PySide6.QtCore import QPoint, Qt
from PySide6.QtGui import QImage
from PySide6.QtTest import QTest
from PySide6.QtWidgets import QApplication

from aester_presence import tray_icon
from presence.orb_widget import ORB_STYLES, PresenceOrb


REQUIRED_STATES = {
    "reposo",
    "dormida",
    "escuchando",
    "pensando",
    "hablando",
    "ejecutando",
    "continuo",
    "silenciado",
    "degradado",
    "error",
}


def _app() -> QApplication:
    return QApplication.instance() or QApplication([])


def _render_state(orb: PresenceOrb, state: str) -> int:
    orb.set_state(state)
    orb.advance_visual(0.8)
    image = QImage(orb.size(), QImage.Format.Format_ARGB32_Premultiplied)
    image.fill(Qt.GlobalColor.transparent)
    orb.render(image)
    raw = bytes(image.constBits())
    return hash(raw)


def test_presence_uses_compact_native_constellation_and_one_timer() -> None:
    _app()
    orb = PresenceOrb()
    metrics = orb.render_metrics()
    assert metrics["renderer"] == "aester-constellation"
    assert metrics["size"] == (228, 164)
    assert metrics["node_count"] == 7
    assert metrics["secondary_count"] == 24
    assert 23 <= metrics["target_fps"] <= 25
    assert len(orb.findChildren(type(orb._timer))) == 1
    assert orb.windowFlags() & Qt.WindowType.WindowStaysOnTopHint
    assert orb.microphone_button_rect.intersected(orb.rect()) == orb.microphone_button_rect
    orb.close()


def test_required_states_render_distinct_constellation_frames() -> None:
    _app()
    orb = PresenceOrb()
    assert REQUIRED_STATES.issubset(ORB_STYLES)
    hashes = {_render_state(orb, state) for state in REQUIRED_STATES}
    assert len(hashes) == len(REQUIRED_STATES)
    assert orb.frames_rendered >= len(REQUIRED_STATES)
    orb.close()


def test_hidden_presence_stops_renderer_and_show_restarts_it() -> None:
    app = _app()
    orb = PresenceOrb()
    orb.show()
    app.processEvents()
    assert orb._timer.isActive()
    orb.hide()
    app.processEvents()
    assert not orb._timer.isActive()
    orb.show()
    app.processEvents()
    assert orb._timer.isActive()
    orb.close()


def test_tray_uses_a_static_constellation_icon() -> None:
    _app()
    icon = tray_icon()
    assert not icon.isNull()
    image = icon.pixmap(64, 64).toImage()
    visible_pixels = sum(
        image.pixelColor(x, y).alpha() > 0
        for y in range(image.height())
        for x in range(image.width())
    )
    assert visible_pixels > 250


def test_microphone_and_body_click_keep_the_existing_signals() -> None:
    app = _app()
    orb = PresenceOrb()
    mic_events: list[bool] = []
    activation_events: list[bool] = []
    orb.microphone_toggled.connect(lambda: mic_events.append(True))
    orb.activated.connect(lambda: activation_events.append(True))
    orb.show()
    app.processEvents()
    QTest.mouseClick(orb, Qt.MouseButton.LeftButton, pos=orb.microphone_button_rect.center())
    QTest.mouseClick(orb, Qt.MouseButton.LeftButton, pos=QPoint(110, 76))
    assert mic_events == [True]
    assert activation_events == [True]
    orb.close()
