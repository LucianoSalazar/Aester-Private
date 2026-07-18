# Aester Chat Flow Map

Fecha: 2026-06-24

## Flujo Normal Antes De La Correccion

1. Usuario escribe en `#chat-input`.
2. `src/components/chat.js`, `handleChatSend()`.
3. `fetch('/api/chat')` o `fetch('/api/chat/upload')`.
4. `server/routes/chat.js`, `router.post('/chat')`.
5. `sendLocal()` llama `handleAesterChat()`.
6. `server/aester/core.js`, `handleAesterChat()`.
7. Ultra fast local si coincide `localFastReply()`.
8. Security guard con `inspectPrompt()`.
9. Recovery Mode si `AESTER_RECOVERY_MODE=true`.
10. Router con `routeMessage()`.
11. Memoria y herramientas si aplica.
12. `ollamaHealth()` y `selectBrain()`.
13. Prompt/memoria/persona.
14. `generateWithFallback()`.
15. `generateOnce()` llamaba a Ollama.
16. `broadcastLocalReply()` emite SSE final.
17. Frontend recibe SSE en `handleChatEvent()`.
18. `handleChatEvent(done)` libera `isWaiting`.

## Puntos De Estado

| Estado | Archivo | Funcion | Antes | Riesgo |
| --- | --- | --- | --- | --- |
| `isWaiting` | `src/components/chat.js` | `handleChatSend()` | Se activaba antes del fetch y se liberaba en ramas separadas o SSE | Alto |
| `activeRunId` | `src/components/chat.js` | `handleChatSend()` / `handleChatEvent()` | Dependia de orden entre JSON y SSE | Alto |
| `AbortController` frontend | `src/components/chat.js` | `handleChatSend()` | No existia para `/api/chat` | Critico |
| timeout frontend | `src/components/chat.js` | `handleChatSend()` | Fallback visual a 60s, no abortaba fetch | Critico |
| `activeGeneration` | `server/aester/ollama.js` | `generateWithFallback()` | Se activaba fuera del fetch real | Alto |
| stream reader | `server/aester/ollama.js` | `generateOnce()` | No se cancelaba en todos los caminos | Critico |
| timeout backend | `server/aester/ollama.js` | `generationTimeoutSignal()` | Abortaba, pero no cerraba reader explicitamente | Alto |

## Flujo Despues De La Correccion

1. Usuario escribe en `#chat-input`.
2. `handleChatSend()` crea `AbortController`.
3. `handleChatSend()` crea timeout duro de 30s.
4. `fetch('/api/chat', { signal })`.
5. `server/routes/chat.js` llama `handleAesterChat()`.
6. `handleAesterChat()` responde ultra rapido local si aplica.
7. Security guard bloquea prompt injection/secretos antes de modelo.
8. Si `AESTER_CHAT_STABILIZATION_MODE=true`, evita herramientas automaticas, memoria grande, Multi-Brain automatico y rutas profundas.
9. `generateWithFallback()` mantiene seleccion de modelo minima.
10. `safeGenerate()` es el unico camino que llama a `/api/generate`.
11. `safeGenerate()` activa `generationBusy`, `activeGeneration`, `activeAbortController`, `activeRequest`.
12. `safeGenerate()` crea timeout duro y usa `signal` en `fetch`.
13. Si hay stream, `safeGenerate()` crea `reader`.
14. `safeGenerate()` cancela `reader` en `finally` si no cerro limpio.
15. `safeGenerate()` limpia siempre: timeout, reader, controller, busy, active generation/request.
16. `/api/chat` devuelve JSON con `text` como respaldo.
17. SSE sigue funcionando, pero si se pierde, el frontend renderiza `result.text`.
18. `handleChatSend()` ejecuta `finally`, limpia timeout, thinking, input, boton y stream visual.

## AbortController Y Timeout

- Frontend: `src/components/chat.js`, `handleChatSend()`, timeout 30000 ms.
- Backend: `server/aester/ollama.js`, `safeGenerate()`, timeout desde config o request.
- Endpoint crudo: `server/routes/llm-raw.js`, request `timeout_ms` con limite 1000-60000 ms.

## Stream Y Reader

- Se abre en `server/aester/ollama.js`, `safeGenerate()`, cuando `stream=true`.
- Se lee con `reader.read()`.
- Se cierra limpio si Ollama termina.
- Se cancela en `finally` si hubo timeout, abort, error, JSON invalido o stream roto.

## Liberacion De UI

- `releaseChatWaitingState()` limpia:
  - `streamSpeedTimer`
  - `agent-stream`
  - `isWaiting`
  - `activeRunId`
  - `chatInput.disabled/readOnly`
  - boton `Enviar`
  - estado visual `idle`

## Manejo De Errores

- Backend no expone stack traces.
- `/api/llm-raw` siempre devuelve JSON.
- Frontend muestra mensaje breve:

```text
El motor local esta lento. Sigo en modo rapido.
```

