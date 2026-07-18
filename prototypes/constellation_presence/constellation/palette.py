"""Official Aester Presence palette and dependency-free color helpers."""

from __future__ import annotations

from typing import Final

RGB = tuple[int, int, int]

PALETTE: Final[dict[str, str]] = {
    "violeta": "#8A5CFF",
    "azul_electrico": "#3D7BFF",
    "cian": "#00E6FF",
    "magenta": "#FF4DFF",
    "dorado_calido": "#FFC966",
    "verde_menta": "#64F5C1",
    "rojo_suave": "#FF6B6B",
    "blanco_palido": "#E6E9FF",
    "fondo": "#03040E",
    "panel": "#080A19",
}


def hex_to_rgb(value: str) -> RGB:
    """Convert a six-digit hex color to an RGB tuple."""
    normalized = value.lstrip("#")
    if len(normalized) != 6:
        raise ValueError(f"Color hexadecimal inválido: {value}")
    return tuple(int(normalized[index : index + 2], 16) for index in (0, 2, 4))  # type: ignore[return-value]


def mix_rgb(left: RGB, right: RGB, amount: float) -> RGB:
    """Linearly interpolate two RGB colors."""
    factor = max(0.0, min(1.0, amount))
    return tuple(round(a + (b - a) * factor) for a, b in zip(left, right))  # type: ignore[return-value]


def desaturate(color: RGB, amount: float) -> RGB:
    """Blend a color toward perceptual grey without changing luminance abruptly."""
    grey = round(color[0] * 0.2126 + color[1] * 0.7152 + color[2] * 0.0722)
    return mix_rgb(color, (grey, grey, grey), amount)
