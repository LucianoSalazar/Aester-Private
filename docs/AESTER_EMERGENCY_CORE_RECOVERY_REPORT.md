# Aester Emergency Core Recovery Report

Fecha: 2026-06-24

## Decision Tecnica

La causa raiz fue mixta:

- Frontend: `/api/chat` no tenia `AbortController`, no tenia timeout real y no liberaba `isWaiting` desde un `finally` unico.
- Backend: el stream de Ollama no tenia cancelacion explicita del `reader` en todos los caminos.
- Arquitectura: el frontend dependia demasiado de que SSE entregara el evento final; si se perdia, la UI podia quedar esperando.

No se encontro evidencia de que el orbe, CSS, layout, paneles visuales o microfono fueran la causa del cuelgue principal.

## Evidencia

- Estado inicial con servidores apagados: frontend/backend no respondian, pero `handleAesterChat('hola')` respondio local en 31 ms.
- Estado tras levantar servidores: endpoints principales HTTP 200.
- `/api/llm-raw` con `qwen2.5:1.5b`: OK, 7407 ms, `state_cleaned=true`.
- Simulacion Ollama offline en puerto invalido: error `network`, 58 ms, `state_cleaned=true`, `generationBusy=false`, `activeGeneration=null`, `activeAbortController=false`.
- Log `data/aester/logs/chat_stability.log`: cada generacion termina con:
  - `cleanup_complete=true`
  - `generationBusy_final=false`
  - `activeGeneration_final=null`
  - `activeAbortController_final=null`

## Que Se Corrigio

- `server/aester/ollama.js`
  - Se creo `safeGenerate()`.
  - Se agrego `generationBusy`.
  - Se agrego `activeAbortController`.
  - Se agrego `activeRequest`.
  - Se agrego cancelacion garantizada de `reader`.
  - Se agrego timeout duro.
  - Se agrego log `chat_stability.log`.
  - `generateWithFallback()` ahora usa `safeGenerate()` como camino unico de modelo.

- `server/routes/llm-raw.js`
  - Nuevo endpoint `POST /api/llm-raw`.
  - Bypassea Multi-Brain, memoria, personalidad, herramientas, voz, n8n y router premium.
  - Siempre devuelve JSON limpio.

- `server/routes/chat.js`
  - `/api/chat` y `/api/chat/upload` devuelven tambien `text` en JSON para fallback del frontend.

- `server/aester/core.js`
  - Se agrego `AESTER_CHAT_STABILIZATION_MODE=true`.
  - En modo estabilizacion evita herramientas automaticas, memoria grande, Multi-Brain automatico y rutas profundas.

- `src/components/chat.js`
  - `handleChatSend()` ahora usa `AbortController`.
  - Timeout frontend: 30000 ms.
  - `finally` obligatorio libera input, boton, `isWaiting`, `activeRunId`, stream visual y estado thinking.
  - Si SSE no entrega el final, renderiza `result.text` desde JSON.

## Que NO Se Toco

- Orbe visual.
- Colores.
- Layout.
- Paneles.
- Tipografias.
- Modelos instalados.
- Supabase.
- Google Drive.
- LM Studio.
- Council Mode.
- Nuevas voces.
- Nuevas herramientas visibles.

## Resultado De `/api/llm-raw`

Request:

```json
{
  "prompt": "responde solo con listo",
  "model": "qwen2.5:1.5b",
  "timeout_ms": 25000,
  "stream": false
}
```

Resultado:

- success: `true`
- provider: `ollama`
- model: `qwen2.5:1.5b`
- total: 7407 ms internos, 7812 ms desde cliente
- stream_closed_cleanly: `true`
- state_cleaned: `true`

## Resultado Ollama Puro

Comandos:

```powershell
ollama ps
ollama list
Invoke-WebRequest -Uri "http://127.0.0.1:11434/api/generate" -Method POST -ContentType "application/json" -Body '{"model":"qwen2.5:1.5b","prompt":"di exactamente: listo","stream":false}'
```

Resultado:

- `ollama ps`: `qwen2.5:1.5b` activo.
- `ollama list`: `qwen2.5:1.5b` instalado.
- 5/5 requests directas terminaron.
- Duraciones: 12680 ms, 2250 ms, 3073 ms, 1924 ms, 14144 ms.
- Conclusion: Ollama responde fuera de Aester, pero puede ser lento y el modelo no siempre sigue instrucciones literales. El bloqueo permanente estaba en Aester, no solo en Ollama.

## Resultado De 50 Mensajes

Prueba secuencial contra `POST /api/chat`:

- Total: 50
- OK: 50
- Fallidos: 0
- Timeouts cliente: 0
- Requests sobre 30s: 0
- Max: 9265 ms
- Promedio: 1293 ms
- Fallbacks: 0

Criterio de cuelgue:

- No se pego el backend.
- No se requirio reinicio.
- `/api/chat` siguio respondiendo despues de prompts normales y repetidos.
- Logs de generacion terminaron con estado limpio.

## Resultado UI

Verificacion en navegador local:

- App abre con titulo `Aester`.
- Overlay de carga oculto.
- Input editable.
- Boton vuelve a `Enviar`.
- Mic no deja pantalla gris.
- Body/html con `opacity=1`, `filter=none`, `pointer-events=auto`.
- Orbe/canvas activo.
- Consola sin errores de la app.

## Riesgos Pendientes

- Ollama puro aun puede tardar 12-14s en algunas respuestas. Aester ya no debe colgarse por eso, pero el motor puede sentirse lento.
- Mientras la estabilidad se confirma, conviene mantener `AESTER_CHAT_STABILIZATION_MODE=true`.
- Si se desactiva estabilizacion, vuelven rutas mas complejas de herramientas/memoria/brain selector y deben probarse por separado.

## Recomendacion Siguiente

- Mantener `qwen2.5:1.5b`.
- Mantener `AESTER_CHAT_STABILIZATION_MODE=true` por ahora.
- No avanzar a modelos nuevos, LM Studio, Multi-Brain avanzado ni integraciones hasta observar estabilidad durante uso real.
- Siguiente fase recomendada: prueba manual larga con Aester abierto en desktop durante 30-60 minutos, sin agregar funciones.
