# Aester Combined Voice And Safe Actions

Fecha: 2026-06-24

## Checkpoint

Checkpoint creado antes de modificar:

```text
C:\Users\salaz\OneDrive\Desktop\Aester-checkpoints\Aester-Combined-Voice-And-Safe-Actions-20260624-231318.zip
```

## Resumen

Se implementaron dos capas nuevas sobre la version oficial estable:

1. Voz desktop con `faster-whisper` como STT principal, Safe Final Mode y Vosk como fallback.
2. Safe Actions Layer Phase 1 con endpoint separado `/api/actions`.

No se redisenaron pantallas, no se tocaron colores, no se modifico visualmente el orbe y no se migro ninguna carpeta.

## Voz

La app desktop ahora recibe transcripcion final desde el puente nativo. Por defecto:

- el streaming parcial esta desactivado;
- la transcripcion final queda editable;
- `autoSend=false`;
- no se llama a Ollama al apretar el microfono;
- no se envia texto parcial al backend.

## Acciones seguras

Las acciones locales se ejecutan solo por solicitudes explicitas a `/api/actions`. No se conectaron automaticamente al chat conversacional.

Protecciones:

- lista blanca de carpetas;
- bloqueo de rutas criticas;
- rechazo de path traversal;
- confirmacion para movimientos reales;
- papelera desactivada hasta contar con reciclaje seguro;
- logs basicos en `server/aester/logs/action_history.json`;
- no se guardan cuerpos completos de documentos en el log.

## Archivos modificados

Voz:

- `desktop_app/voice/stt_provider.py`
- `desktop_app/voice/audio_capture.py`
- `desktop_app/voice/voice_engine.py`
- `desktop_app/voice/voice_state.py`
- `src/components/chat.js`
- `server/aester/voice/voice_config.js`
- `server/aester/voice/voice_status.js`
- `.env.example`
- `desktop_app/requirements.txt`

Acciones:

- `server/index.js`
- `server/routes/actions.js`
- `server/aester/actions/*`
- `server/aester/logs/*`
- `server/aester/personality/personality_layer.js`
- `server/aester/tests/safe_actions.test.js`

Documentacion:

- `docs/AESTER_FASTER_WHISPER_STREAMING_STT.md`
- `docs/AESTER_STT_QUALITY_REPORT.md`
- `docs/AESTER_SAFE_ACTIONS_LAYER_PHASE1.md`
- `docs/AESTER_COMBINED_VOICE_AND_SAFE_ACTIONS.md`

## Pruebas esperadas

```powershell
npm run build
node --check .\server\routes\actions.js
node .\server\aester\tests\safe_actions.test.js
python .\desktop_app\main.py --check
```

Tambien se deben verificar:

- `http://localhost:8001`
- `http://localhost:9999/api/status`
- `http://localhost:9999/api/voice/status`
- `http://localhost:9999/api/actions/status`

## Pruebas realizadas

- `npm run build`: OK.
- `node --check` en JS modificados: OK.
- `python -m py_compile` en modulos desktop/voz modificados: OK.
- `python .\desktop_app\main.py --check`: OK.
- Importacion `faster_whisper`: OK.
- `NativeVoiceEngine.get_status()`: proveedor activo `faster_whisper`, Safe Final Mode, `auto_send=false`.
- `node .\server\aester\tests\safe_actions.test.js`: OK.
- Frontend `http://localhost:8001`: responde 200.
- Backend `http://localhost:9999/api/status`: responde.
- `http://localhost:9999/api/voice/status`: reporta faster-whisper instalado y Vosk fallback disponible.
- `http://localhost:9999/api/actions/status`: reporta capa activa y 8 herramientas.
- `/api/chat` con `hola`: responde local rapido.
- `/api/llm-raw` con `Responde solo OK`: responde `OK` usando `qwen2.5:1.5b`.
- Ollama directo `http://127.0.0.1:11434/api/tags`: activo, incluye `qwen2.5:1.5b`.
- `/api/actions` dry-run YouTube y Spotify: OK.
- `/api/actions` crear Word: OK, creado en `%USERPROFILE%\Documents\Aester`.
- `/api/actions` move dry-run: OK.

Pendiente fisico:

- Validar una frase hablada real con el microfono de Windows.
- Confirmar auditivamente la salida TTS en el equipo.

## Estado final esperado

- Aester abre estable.
- Voz y texto siguen disponibles.
- El microfono no debe bloquear ni oscurecer toda la UI.
- Faster-whisper queda como STT principal.
- Vosk queda como fallback.
- Acciones locales quedan encapsuladas en `/api/actions`.
- No hay borrado permanente.
