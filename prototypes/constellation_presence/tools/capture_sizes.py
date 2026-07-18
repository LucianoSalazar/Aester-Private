"""Validate Central, Companion and Tray legibility in the four key states."""

from __future__ import annotations

import io
import os
import sys
from pathlib import Path

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from PIL import Image, ImageDraw, ImageFont
from PySide6.QtCore import QBuffer, QByteArray, QIODevice
from PySide6.QtWidgets import QApplication

from constellation.model import PerformanceMode
from constellation.states import STATE_SPECS
from constellation.widget import ConstellationWidget


KEY_STATES = ("reposo", "escuchando", "pensando", "dormida")


def pillow_image(widget: ConstellationWidget) -> Image.Image:
    data = QByteArray()
    buffer = QBuffer(data)
    buffer.open(QIODevice.OpenModeFlag.WriteOnly)
    widget.grab().save(buffer, "PNG")
    return Image.open(io.BytesIO(bytes(data))).convert("RGBA")


def render(app, state: str, size: tuple[int, int], mode: PerformanceMode, transparent: bool) -> Image.Image:
    widget = ConstellationWidget(mode=mode, transparent=transparent, show_hud=not transparent)
    widget._timer.stop()
    widget.resize(*size)
    widget.show()
    widget.set_state(state)
    for _ in range(18):
        widget.engine.advance(0.05)
    app.processEvents()
    image = pillow_image(widget)
    widget.close()
    return image


def font(size: int):
    for path in (Path("C:/Windows/Fonts/segoeui.ttf"), Path("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf")):
        if path.exists():
            return ImageFont.truetype(str(path), size)
    return ImageFont.load_default()


def main() -> int:
    app = QApplication.instance() or QApplication([])
    sheet = Image.new("RGBA", (960, 1120), "#03040e")
    draw = ImageDraw.Draw(sheet)
    title_font, label_font = font(15), font(12)
    headers = (("CENTRAL · 640 PX", 20), ("COMPAÑERA · 96 PX", 660), ("BANDEJA · 24 PX", 820))
    for label, x in headers:
        draw.text((x, 16), label, fill="#c894ff", font=label_font)
    for row, state in enumerate(KEY_STATES):
        y = 52 + row * 266
        central = render(app, state, (640, 420), PerformanceMode.BALANCED, False).resize((600, 394))
        companion = render(app, state, (96, 82), PerformanceMode.BALANCED, True)
        tray = render(app, state, (24, 24), PerformanceMode.LOW_POWER, True)
        sheet.paste(central, (20, y), central)
        sheet.paste(companion, (690, y + 120), companion)
        sheet.paste(tray, (870, y + 148), tray)
        draw.text((640, y + 14), STATE_SPECS[state].label, fill="#e6e9ff", font=title_font)
    output = ROOT / "artifacts" / "size-matrix.png"
    output.parent.mkdir(parents=True, exist_ok=True)
    sheet.convert("RGB").save(output, optimize=True)
    print(output)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
