# Aester Native Desktop Voice Conversation

Fecha: 2026-06-24

## Objetivo

Crear una capa de voz nativa desktop separada del nucleo estable de chat:

`microfono -> STT local -> /api/chat -> respuesta -> TTS local`

No se toca `safeGenerate`, `/api/chat`, `/api/llm-raw`, Multi-Brain, Security Layer, layout ni orbe.

## Checkpoint

Creado antes de modificar:

`C:\Users\salaz\OneDrive\Desktop\Aester-checkpoints\Aester-Native-Desktop-Voice-Conversation-20260624-211207.zip`

## Que se implemento

- Arquitectura Python en `desktop_app/voice/`.
- Push-to-talk como modo inicial.
- Bridge QtWebChannel entre PySide6 y frontend.
- Estado visual minimo para:
  - idle;
  - listening;
  - transcribing;
  - thinking;
  - speaking;
  - error.
- TTS nativo local con `pyttsx3`.
- STT offline preparado con Vosk.
- Captura de audio nativa preparada con `pyaudio`.
- Limpieza de audio temporal.
- Timeouts y cancelacion.
- Fallback limpio si STT no esta configurado.
- Endpoint diagnostico `GET /api/voice/status`.

## Que NO se implemento

- No se implemento escucha infinita por defecto.
- No se implemento wake word.
- No se implemento conversation loop activo.
- No se implemento Web Speech como solucion desktop.
- No se uso Windows + H.
- No se instalaron modelos grandes.
- No se enviaron audios a servicios externos.
- No se implementaron Spotify, YouTube, Word ni Safe Actions.

## Archivos creados

- `desktop_app/voice/__init__.py`
- `desktop_app/voice/audio_capture.py`
- `desktop_app/voice/stt_provider.py`
- `desktop_app/voice/tts_provider.py`
- `desktop_app/voice/voice_bridge.py`
- `desktop_app/voice/voice_engine.py`
- `desktop_app/voice/voice_state.py`
- `server/aester/voice/voice_config.js`
- `server/aester/voice/voice_status.js`
- `docs/AESTER_NATIVE_VOICE_DIAGNOSIS.md`
- `docs/AESTER_NATIVE_DESKTOP_VOICE_CONVERSATION.md`

## Archivos modificados

- `desktop_app/main.py`
- `src/components/chat.js`
- `server/routes/voice.js`
- `server/aester/voice/voice-status.js`

## Flujo push-to-talk

1. Usuario presiona el boton de microfono en la app desktop.
2. Frontend llama `window.__AESTER_NATIVE_VOICE_BRIDGE__.status()`.
3. Si el engine esta listo, llama `startPushToTalk()`.
4. Python captura audio temporal.
5. Vosk transcribe.
6. Python manda el texto a `/api/chat`.
7. Frontend muestra transcripcion y respuesta.
8. Python habla la respuesta con TTS local.
9. El estado vuelve siempre a `idle`.

## Estado actual real

El motor esta integrado, pero STT real no queda activo porque falta Vosk:

- `pyaudio`: disponible;
- `pyttsx3`: disponible;
- `vosk`: no instalado;
- modelo Vosk: no configurado.

Por eso el click de microfono desktop muestra:

`Voz nativa no configurada: falta instalar vosk.`

Esto es intencional: Aester no finge transcripcion y no queda bloqueado.

## Como activar STT local

Instalar Vosk:

```powershell
pip install vosk
```

Configurar modelo espanol local:

```powershell
$env:AESTER_VOSK_MODEL_PATH="C:\ruta\al\modelo\vosk-es"
```

Luego abrir Aester desktop:

```powershell
python .\desktop_app\main.py
```

## Como probar push-to-talk

1. Abrir app desktop.
2. Presionar microfono.
3. Si Vosk no esta configurado, debe aparecer un error limpio y el input debe seguir editable.
4. Si Vosk esta configurado, decir:

`Hola Aester, me escuchas?`

5. Aester debe transcribir, enviar a `/api/chat`, mostrar respuesta y hablar.

## Endpoint de diagnostico

```powershell
Invoke-WebRequest http://127.0.0.1:9999/api/voice/status -UseBasicParsing
```

Este endpoint no captura audio. Solo informa configuracion.

## Diferencia entre tecnologias

- Web Speech:
  - navegador;
  - no confiable en QWebEngine.

- Windows + H:
  - dictado manual;
  - no controla el flujo de conversacion de Aester.

- Voz nativa Aester:
  - Python local;
  - usa microfono;
  - usa STT local;
  - usa `/api/chat`;
  - usa TTS local.

## Proxima fase

La arquitectura deja preparado `conversation_loop`, pero queda desactivado por defecto. La fase posterior puede activar:

- escuchar;
- responder;
- hablar;
- volver a escuchar.

## Fase posterior separada

Despues de estabilizar voz nativa, puede ejecutarse:

`AESTER SAFE ACTIONS LAYER - PHASE 1`

Esa fase incluira Spotify, YouTube, Word, Action Router, Tool Registry y File Guard. No se implemento aqui por regla explicita de esta fase.
