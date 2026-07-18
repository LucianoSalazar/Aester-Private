import asyncio
import os
import tempfile
from pathlib import Path

import edge_tts


VOICE = "es-UY-MateoNeural"
RATE = "-5%"
PITCH = "-2Hz"
VOLUME = "+0%"


async def generar_audio(texto: str, archivo_salida: str) -> str:
    """Genera un archivo MP3 utilizando la voz oficial de Aester."""
    if not texto or not texto.strip():
        raise ValueError("El texto no puede estar vacío.")

    comunicacion = edge_tts.Communicate(
        text=texto.strip(),
        voice=VOICE,
        rate=RATE,
        pitch=PITCH,
        volume=VOLUME,
    )

    await comunicacion.save(archivo_salida)
    return archivo_salida


def hablar(texto: str) -> None:
    """Genera y reproduce inmediatamente la voz de Aester."""
    archivo_temporal = Path(tempfile.gettempdir()) / "aester_voice_output.mp3"

    asyncio.run(generar_audio(texto, str(archivo_temporal)))

    if not archivo_temporal.exists():
        raise FileNotFoundError("No se pudo generar el audio de Aester.")

    os.startfile(str(archivo_temporal))


if __name__ == "__main__":
    hablar(
        "Hola Luciano. Soy Aester. "
        "Mi sistema de voz está operativo y listo para acompañarte."
    )
