"""Small cross-platform font fallback for headless Qt rendering."""

from __future__ import annotations

from pathlib import Path

from PySide6.QtGui import QFontDatabase


_FAMILY: str | None = None


def ensure_application_font() -> str:
    """Return a UI family, loading a system font when offscreen Qt exposes none."""
    global _FAMILY
    if _FAMILY is not None:
        return _FAMILY
    preferred = ("Segoe UI", "Inter", "Arial", "DejaVu Sans", "Liberation Sans")
    families = set(QFontDatabase.families())
    for family in preferred:
        if family in families:
            _FAMILY = family
            return family
    candidates = (
        Path("C:/Windows/Fonts/segoeui.ttf"),
        Path("C:/Windows/Fonts/arial.ttf"),
        Path("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),
        Path("/usr/share/fonts/truetype/liberation2/LiberationSans-Regular.ttf"),
        Path("/System/Library/Fonts/SFNS.ttf"),
    )
    for path in candidates:
        if not path.exists():
            continue
        identifier = QFontDatabase.addApplicationFont(str(path))
        loaded = QFontDatabase.applicationFontFamilies(identifier) if identifier >= 0 else []
        if loaded:
            _FAMILY = loaded[0]
            return _FAMILY
    _FAMILY = "Sans Serif"
    return _FAMILY
