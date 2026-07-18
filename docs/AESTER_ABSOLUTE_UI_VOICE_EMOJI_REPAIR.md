# AESTER_ABSOLUTE_UI_VOICE_EMOJI_REPAIR

Fecha: 2026-07-02
Base de trabajo: `D:\Aester\Aester_Activo`
Ruta legacy prohibida: `C:\Users\salaz\OneDrive\Desktop\Aester-Jarvis-UI-CLEAN-ORIGINAL`

## 1. Checkpoint

Checkpoint creado antes de modificar codigo:

`C:\Users\salaz\OneDrive\Desktop\Aester-checkpoints\Aester-BEFORE-ABSOLUTE-UI-VOICE-EMOJI-REPAIR-20260701-234806-source.zip`

Contenido excluido del checkpoint: `node_modules`, `.git`, `dist`, `build`, `cache`, `tmp`, `temp`, `__pycache__`, `.venv`, `*.log`.

## 2. Causa raiz del parpadeo

La causa real no era una animacion individual, sino la competencia de transform/opacity entre capas:

- El estado `agent-stream` alimenta `--avatar-audio-level`.
- El loop principal tambien puede escribir nivel de audio desde `updateAvatarPresenceAudio`.
- El halo anterior mezclaba respiracion visual y reactividad de audio sobre el mismo elemento visual.

La correccion deja `.avatar-halo` como ancla estable de composicion y mueve la funcionalidad dinamica a capas separadas:

- `.avatar-halo::before`: respiracion visual real mediante `avatarHaloLayerBreathe`.
- `.avatar-halo::after`: pulso reactivo a `--avatar-audio-level`, incluyendo estado `speaking`.

Esto no apaga la funcionalidad: la respiracion y el pulso de audio siguen activos, pero ya no pelean por el mismo transform/opacity.

## 3. Archivos relacionados con flicker

- `src\ui\avatar\avatar-presence.js`: suavizado y decaimiento de audio; evita que ceros inmediatos del loop principal borren el pulso vivo del stream.
- `src\ui\avatar\halo-renderer.js`: mantiene la escritura de `--avatar-audio-level` en la raiz de AvatarPresence.
- `src\ui\theme\theme.css`: separacion visual del halo en ancla estable, capa de respiracion y capa reactiva al audio.

## 4. Causa raiz de la voz desktop

La voz nativa estaba configurada, pero el flujo de respuestas escritas no entraba primero por el bridge desktop. En la practica:

- `desktop_app\main.py` expone `window.__AESTER_NATIVE_VOICE_BRIDGE__`.
- La UI tenia `callNativeVoice()`, pero `speakText()` preferia browser/API TTS.
- Algunos consumidores solo leian `text`; si el backend o un puente devolvia `texto`, `response`, `reply`, `answer` o `message`, la respuesta podia quedar vacia para UI/voz.

La correccion hace que desktop use primero `bridge.speak()` y solo caiga a browser/API si el bridge nativo no responde.

## 5. Archivos modificados para voz y compatibilidad

- `src\components\chat.js`
  - `extractAesterText()` acepta `texto`, `text`, `response`, `reply`, `answer`, `message`.
  - `speakText()` intenta primero `window.__AESTER_NATIVE_VOICE_BRIDGE__.speak()` cuando `window.__AESTER_DESKTOP_APP__ === true`.
  - Eventos SSE, respuestas directas y eventos de voz nativa usan el extractor comun.

- `server\routes\chat.js`
  - Normaliza respuestas y devuelve aliases: `text`, `texto`, `response`, `reply`, `answer`, `message`.

- `server\routes\voice.js`
  - La respuesta local de voz acepta los mismos aliases.

- `desktop_app\voice\voice_engine.py`
  - `_send_to_chat()` extrae respuesta desde `texto/text/response/reply/answer/message`.

## 6. Expresividad con emojis

Se ajusto la personalidad para permitir emojis naturales sin convertir cada respuesta en decoracion fija.

Archivos:

- `server\aester\persona.js`
- `server\aester\conversation\prompt_builder.js`
- `server\aester\core.js`

Reglas:

- El LLM puede usar 1 a 3 emojis cuando aportan tono.
- Respuestas exactas, comandos o formatos estrictos no se adornan.
- El modo ultrarapido local puede agregar un emoji contextual en saludos, agradecimientos, bugs o explicaciones.

## 7. Verificacion objetiva

### Build y sintaxis

- `npm run build`: OK.
- `node --check src\components\chat.js server\routes\chat.js server\routes\voice.js server\aester\core.js server\aester\persona.js server\aester\conversation\prompt_builder.js`: OK.
- `python .\desktop_app\main.py --check`: OK.
- `python -m py_compile desktop_app\voice\voice_engine.py`: OK.

### Endpoints

Servidor fresco usado:

- Backend: `http://127.0.0.1:9999`
- Frontend: `http://127.0.0.1:8001`

Resultados:

- `GET /api/status`: OK.
- `GET /api/memory/status`: OK.
- `GET /api/actions/status`: OK.
- `GET /api/voice/status`: OK, `desktopNativeVoice: true`, `ttsProvider: windows_sapi`.
- `POST /api/chat` con `responde solo con listo`: OK, respuesta exacta `listo` y aliases completos.
- `POST /api/chat` con `hola Aester`: OK, respuesta natural con emoji y aliases completos.
- `GET /api/llm-raw`: no es ruta API valida; el servidor devuelve HTML de la app por fallback SPA.
- `POST /api/llm-raw`: ruta valida; respondio controladamente con timeout local, sin caida.
- Web Search por `/api/chat`: ruta detectada como `web_search`; n8n/Tavily no respondio y se devolvio fallback explicito. No se modifico n8n.

### Evidencia visual 120s

Script de verificacion:

`D:\Aester\Aester_Activo\tmp\absolute-repair-run\verify-ui-cdp.mjs`

Artefactos:

- `D:\Aester\Aester_Activo\tmp\absolute-repair-run\ui-voice-flicker-120s-report.json`
- `D:\Aester\Aester_Activo\tmp\absolute-repair-run\ui-initial.png`
- `D:\Aester\Aester_Activo\tmp\absolute-repair-run\ui-final-120s.png`

Resumen de medicion:

- Duracion: 124093 ms.
- Muestras: 203.
- Mensajes enviados desde UI: 5.
- Bridge nativo mockeado usado: true.
- Transform unico del halo raiz: `matrix(1, 0, 0, 1, -280, -280)`.
- Animaciones inesperadas en halo raiz: 0.
- Muestras invisibles: 0.
- Salto maximo de ancho del halo: 0 px.
- En ventana estable de `speaking` con audio: 32 muestras, 0 ceros de audio.
- Audio estable en `speaking`: min 0.258, max 0.658.
- Opacidad de `::after` reactiva en `speaking`: min 0.31416, max 0.57104.
- `::before` mantiene `avatarHaloLayerBreathe`.

## 8. No tocado

- No se cambio modelo.
- No se agrego `safeGenerate` nuevo.
- No se cambio sistema de memoria.
- No se modificaron workflows n8n.
- No se modifico bridge Telegram.
- No se instalaron dependencias pesadas.
- No quedaron cambios persistentes en la carpeta legacy prohibida; se verifico que no existe el temporal de prueba alli.

## 9. Riesgos pendientes

- Telegram no se pudo probar end-to-end desde el canal externo en este entorno; solo se verifico que el backend mantiene aliases compatibles para bridges.
- n8n esta desactivado/no disponible, por lo que Web Search responde con fallback. Esto no es regresion de codigo.
- `POST /api/llm-raw` depende de Ollama/modelo local; en la prueba respondio timeout controlado.

## 10. Rollback

Para rollback completo, restaurar desde:

`C:\Users\salaz\OneDrive\Desktop\Aester-checkpoints\Aester-BEFORE-ABSOLUTE-UI-VOICE-EMOJI-REPAIR-20260701-234806-source.zip`

Para rollback selectivo, revisar estos archivos:

- `src\components\chat.js`
- `server\routes\chat.js`
- `server\routes\voice.js`
- `desktop_app\voice\voice_engine.py`
- `server\aester\persona.js`
- `server\aester\conversation\prompt_builder.js`
- `server\aester\core.js`
- `src\ui\avatar\avatar-presence.js`
- `src\ui\theme\theme.css`
