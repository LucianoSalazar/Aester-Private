# Aester Faster-Whisper STT

Fecha: 2026-06-24
Actualizacion: Safe Final Mode aplicado el 2026-06-25

## Objetivo

Usar `faster-whisper` como motor principal de transcripcion local, manteniendo Vosk como fallback y sin cambiar la interfaz visual de Aester.

## Estado actual

Aester usa Safe Final Mode:

- no usa streaming parcial por chunks;
- graba una frase completa;
- detecta silencio final;
- transcribe una sola vez;
- deja el texto final en el input;
- mantiene `autoSend=false`;
- usa modelo `base` por defecto;
- conserva Vosk como fallback.

## Implementacion

Archivos principales:

- `desktop_app/voice/stt_provider.py`
- `desktop_app/voice/audio_capture.py`
- `desktop_app/voice/voice_engine.py`
- `desktop_app/voice/voice_state.py`
- `server/aester/voice/voice_config.js`
- `server/aester/voice/voice_status.js`
- `src/components/chat.js`

El proveedor STT ahora intenta usar `faster_whisper` por defecto. Si no esta disponible o no puede cargar, conserva la capacidad de volver a Vosk cuando exista un modelo local configurado.

## Configuracion

Variables nuevas o actualizadas:

- `AESTER_STT_PROVIDER=faster_whisper`
- `AESTER_WHISPER_MODEL=base`
- `AESTER_WHISPER_DEVICE=cpu`
- `AESTER_WHISPER_COMPUTE_TYPE=int8`
- `AESTER_WHISPER_LANGUAGE=es`
- `AESTER_WHISPER_BEAM_SIZE=1`
- `AESTER_WHISPER_VAD=true`
- `AESTER_WHISPER_TIMEOUT_SECONDS=55`
- `AESTER_VOICE_STREAMING_TRANSCRIPT=false`
- `AESTER_VOICE_PARTIAL_CHUNK_SECONDS=1.5`
- `AESTER_VOICE_AUTO_SEND=false`

## Flujo

1. El usuario presiona el microfono en la app desktop.
2. `audio_capture.py` captura audio local en mono 16 kHz.
3. `voice_engine.py` espera el silencio final.
4. `stt_provider.py` transcribe una sola vez con `faster-whisper`.
5. `chat.js` recibe el evento final `transcript`.
6. La transcripcion final queda en el input.
7. Aester no envia automaticamente el texto salvo que `AESTER_VOICE_AUTO_SEND=true`.

## Fallback

Si `faster-whisper` falla:

- Aester reporta el error de voz sin congelar la interfaz.
- Vosk queda disponible como fallback si `vosk` y el modelo local existen.
- El modo texto sigue funcionando.

## Estado TTS

No se reemplazo TTS. Aester conserva `pyttsx3` / Windows SAPI como ruta local. La configuracion de ElevenLabs queda preparada pero desactivada.

## Instalacion

Dependencias documentadas en:

- `desktop_app/requirements.txt`

Comando:

```powershell
python -m pip install -r desktop_app/requirements.txt
```

En esta fase se verifico la disponibilidad de `faster_whisper`.
