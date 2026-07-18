# Aester Native Voice Diagnosis

Fecha: 2026-06-24

## Resultado

La app desktop ya no debe depender de Web Speech API para voz nativa. QWebEngine no expone `SpeechRecognition` de forma confiable, asi que la solucion correcta es un puente Python local.

## Capacidades detectadas

- PySide6/QWebEngine: disponible.
- QtWebChannel: disponible.
- Microfono por Python:
  - `pyaudio`: disponible.
  - `sounddevice`: no instalado.
- STT local:
  - `vosk`: no instalado.
  - modelo Vosk local: no configurado.
- TTS local:
  - `pyttsx3`: disponible.
  - `win32com`: disponible.

## Separacion de soluciones

- Web Speech API:
  - util en Chrome si el navegador la soporta;
  - no confiable como solucion desktop en QWebEngine;
  - no se usa como solucion desktop nativa.

- Windows + H:
  - sirve como dictado manual del sistema;
  - no integra escuchar, transcribir, enviar al chat y hablar;
  - no se usa como solucion principal.

- STT nativo Python:
  - solucion objetivo;
  - preparado con proveedor Vosk offline;
  - queda en `not_configured` hasta instalar `vosk` y configurar un modelo local.

- TTS nativo Windows:
  - disponible via `pyttsx3`;
  - permite que Aester hable localmente sin depender del navegador.

## Estado actual del engine

Prueba directa:

- `capture_available = True`
- `stt_available = False`
- `stt_reason = vosk_missing`
- `tts_available = True`
- `ready = False`

Mensaje limpio:

`Voz nativa no configurada: falta instalar vosk.`

## Configuracion recomendada

Variables soportadas:

```env
AESTER_VOICE_MODE=native_desktop
AESTER_VOICE_CAPTURE_MODE=push_to_talk
AESTER_VOICE_AUTO_SEND=true
AESTER_VOICE_MAX_RECORD_SECONDS=12
AESTER_VOICE_SILENCE_TIMEOUT_MS=1500
AESTER_VOICE_TTS_ENABLED=true
AESTER_STT_PROVIDER=vosk
AESTER_VOSK_MODEL_PATH=C:\ruta\al\modelo\vosk-es
AESTER_TTS_PROVIDER=windows_sapi
AESTER_TTS_MAX_CHARS=700
AESTER_TTS_RATE=normal
AESTER_TTS_VOLUME=default
AESTER_TTS_INTERRUPT_ON_NEW_INPUT=true
```

## Para activar STT real

Instalar paquete Python:

```powershell
pip install vosk
```

Despues descargar un modelo Vosk liviano en espanol y definir:

```powershell
$env:AESTER_VOSK_MODEL_PATH="C:\ruta\al\modelo\vosk-es"
```

No se instalo automaticamente porque los modelos de STT pueden ser pesados y deben quedar bajo control del usuario.

## Riesgo controlado

Sin Vosk, el boton de microfono desktop no intenta grabar ni transcribir. Devuelve error limpio y mantiene el input funcionando.
