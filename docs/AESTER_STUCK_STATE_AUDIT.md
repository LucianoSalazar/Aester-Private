# Aester Stuck State Audit

Fecha: 2026-06-24

## Tabla De Riesgos

| Riesgo | Archivo | Activacion | Limpieza previa | Clasificacion | Correccion |
| --- | --- | --- | --- | --- | --- |
| Fetch de chat sin abort | `src/components/chat.js` | `handleChatSend()` al enviar mensaje | No habia abort real | Critico | Se agrego `AbortController` y timeout 30s |
| `isWaiting` pegado | `src/components/chat.js` | Antes de `fetch('/api/chat')` | Ramas sueltas y SSE final | Critico | `releaseChatWaitingState()` en `finally` |
| `activeRunId` stale | `src/components/chat.js` | Al recibir JSON | Dependia de orden SSE/JSON | Alto | `completedRunId` evita duplicados y `finally` limpia |
| Fallback visual 60s | `src/components/chat.js` | `setTimeout` despues del fetch | No abortaba request | Alto | Reemplazado por timeout real 30s |
| Reader de Ollama abierto | `server/aester/ollama.js` | `res.body.getReader()` | Solo dependia de cierre natural | Critico | `safeGenerate()` cancela reader en `finally` |
| `activeGeneration` duplicado | `server/aester/ollama.js` | `generateWithFallback()` | Limpieza parcial por id | Alto | Estado movido a `safeGenerate()` |
| Falta de endpoint aislado | Backend | No existia | N/A | Alto | Nuevo `POST /api/llm-raw` |
| Timeout backend sin estado unico | `server/aester/ollama.js` | `generationTimeoutSignal()` | Cancelaba timer, no todos los recursos | Alto | Timeout duro dentro de `safeGenerate()` |
| Logs insuficientes | Backend | Generacion local | `ollama.log` parcial | Medio | Nuevo `data/aester/logs/chat_stability.log` |
| n8n timeout | `server/aester/n8n-client.js` | Webhook externo | Ya tenia `AbortController` y `finally` | Bajo | Sin cambios |
| Ollama health cache/localOnly | `server/aester/ollama.js` | Health checks | Cache con cooldown | Medio | Sin cambios funcionales; estabilizacion evita rutas complejas |
| Desktop process cleanup | `desktop_app/main.py` | Cierre app | Ya usa `psutil`/wait/terminate | Medio | Sin cambios |

## Estados Buscados

Busquedas realizadas:

```text
generationBusy, activeGeneration, activeRequest, activeAbortController,
activeController, AbortController, isGenerating, stream, reader, fetch,
timeout, setTimeout, clearTimeout, localOnlyActive, cooldown, pending,
queue, thinking, disabled
```

## Causa Raiz Tecnica

El problema era mixto:

- Frontend podia dejar `isWaiting` vivo porque no tenia abort/finally en `/api/chat`.
- Backend podia dejar recursos de stream sin cancelacion explicita si Ollama fallaba o se cortaba.
- La ruta normal dependia demasiado del orden SSE/JSON.

La correccion se centro en limpiar estados en un solo lugar por capa:

- frontend: `finally` en `handleChatSend()`;
- backend: `finally` en `safeGenerate()`.

## Pendientes Vigilados

- Si Ollama se queda bloqueado internamente fuera de Aester, Aester debe devolver timeout/fallback, pero el proceso Ollama podria necesitar revision externa.
- Si el usuario activa funciones fuera del modo estabilizacion, vuelven rutas mas complejas; mantener `AESTER_CHAT_STABILIZATION_MODE=true` hasta terminar prueba larga.
