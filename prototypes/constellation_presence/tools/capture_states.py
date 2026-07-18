"""Render one PNG and one animated GIF for every visual state."""

from __future__ import annotations

import hashlib
import io
import json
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
from constellation.states import STATE_ORDER, STATE_SPECS
from constellation.widget import ConstellationWidget


def qpixmap_to_pillow(pixmap) -> Image.Image:
    data = QByteArray()
    buffer = QBuffer(data)
    buffer.open(QIODevice.OpenModeFlag.WriteOnly)
    pixmap.save(buffer, "PNG")
    return Image.open(io.BytesIO(bytes(data))).convert("RGBA")


def digest(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def label_font():
    for path in (
        Path("C:/Windows/Fonts/segoeui.ttf"),
        Path("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),
    ):
        if path.exists():
            return ImageFont.truetype(str(path), 13)
    return ImageFont.load_default()


def main() -> int:
    app = QApplication.instance() or QApplication([])
    screenshot_dir = ROOT / "artifacts" / "screenshots"
    gif_dir = ROOT / "artifacts" / "gifs"
    screenshot_dir.mkdir(parents=True, exist_ok=True)
    gif_dir.mkdir(parents=True, exist_ok=True)
    manifest: dict[str, object] = {"size": [640, 420], "frames_per_gif": 20, "states": {}}
    contact_tiles: list[tuple[str, Image.Image]] = []

    for state in STATE_ORDER:
        widget = ConstellationWidget(mode=PerformanceMode.BALANCED)
        widget._timer.stop()
        widget.resize(640, 420)
        widget.show()
        widget.set_state(state)
        frames: list[Image.Image] = []
        for frame_index in range(20):
            widget.engine.set_audio_level(0.24 + (frame_index % 7) * 0.10)
            widget.engine.advance(0.05)
            widget.update()
            app.processEvents()
            frames.append(qpixmap_to_pillow(widget.grab()))
        png_path = screenshot_dir / f"{state}.png"
        gif_path = gif_dir / f"{state}.gif"
        frames[12].save(png_path, optimize=True)
        frames[0].save(
            gif_path,
            save_all=True,
            append_images=frames[1:],
            duration=70,
            loop=0,
            optimize=True,
            disposal=2,
        )
        contact_tiles.append((STATE_SPECS[state].label, frames[12].resize((320, 210))))
        manifest["states"][state] = {
            "label": STATE_SPECS[state].label,
            "png": str(png_path.relative_to(ROOT)),
            "gif": str(gif_path.relative_to(ROOT)),
            "png_sha256": digest(png_path),
            "gif_sha256": digest(gif_path),
        }
        widget.close()

    sheet = Image.new("RGB", (960, 5 * 244), "#03040e")
    draw = ImageDraw.Draw(sheet)
    font = label_font()
    for index, (label, tile) in enumerate(contact_tiles):
        column, row = index % 3, index // 3
        x, y = column * 320, row * 244
        sheet.paste(tile.convert("RGB"), (x, y))
        draw.text((x + 14, y + 216), label, fill="#c894ff", font=font)
    contact_path = ROOT / "artifacts" / "contact-sheet.png"
    contact_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(contact_path, optimize=True)
    manifest["contact_sheet"] = str(contact_path.relative_to(ROOT))
    manifest["contact_sheet_sha256"] = digest(contact_path)
    (ROOT / "artifacts" / "capture-manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    print(f"Generated {len(STATE_ORDER)} PNGs, {len(STATE_ORDER)} GIFs and {contact_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
