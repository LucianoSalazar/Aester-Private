from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass


@dataclass(frozen=True)
class PresenceCommand:
    name: str
    response: str
    requires_confirmation: bool = False


COMMANDS = {
    "silence": PresenceCommand("silence", "De acuerdo. Vuelvo a esperar la palabra Aester."),
    "mute": PresenceCommand("mute", "De acuerdo. Apago el micrófono de Presence."),
    "retire": PresenceCommand("retire", "De acuerdo. Me retiro."),
    "hide": PresenceCommand("hide", "De acuerdo. Oculto el orbe."),
    "show": PresenceCommand("show", "Aquí estoy."),
    "open_aester": PresenceCommand("open_aester", "Abro Aester."),
    "disable_autostart": PresenceCommand(
        "disable_autostart",
        "Necesito tu confirmación visual para desactivar el inicio automático.",
        requires_confirmation=True,
    ),
}


def normalize_command(text: str) -> str:
    value = unicodedata.normalize("NFKD", str(text or ""))
    value = "".join(char for char in value if not unicodedata.combining(char))
    value = re.sub(r"[^a-z0-9]+", " ", value.casefold()).strip()
    words = value.split()
    if words and words[0] in {"aester", "aster", "ester", "hester"}:
        words = words[1:]
    return " ".join(words)


def classify_presence_command(text: str) -> PresenceCommand | None:
    phrase = normalize_command(text)
    if phrase in {"silencio", "termina la conversacion", "finaliza la conversacion"}:
        return COMMANDS["silence"]
    if phrase in {"deja de escuchar", "apaga el microfono", "apaga tu microfono"}:
        return COMMANDS["mute"]
    if phrase in {"puedes retirarte", "retirate"}:
        return COMMANDS["retire"]
    if phrase in {"escondete", "oculta el orbe", "ocultate"}:
        return COMMANDS["hide"]
    if phrase in {"vuelve", "muestrate", "muestra el orbe"}:
        return COMMANDS["show"]
    if phrase in {"abre aester", "abre la interfaz de aester"}:
        return COMMANDS["open_aester"]
    if phrase in {
        "desactiva tu inicio automatico",
        "desactiva el inicio automatico",
        "desactiva tu autoarranque",
    }:
        return COMMANDS["disable_autostart"]
    return None
