# Aester Emergency Core Recovery

Fecha: 2026-06-24
Hora inicial: 17:31 America/Santiago

## Checkpoint

Checkpoint creado antes de modificar archivos:

```text
C:\Users\salaz\OneDrive\Desktop\Aester-checkpoints\Aester-Emergency-Core-Recovery-20260624-173012.zip
```

El checkpoint conserva el proyecto fuente estable y excluye dependencias/artefactos pesados generables como `node_modules`, `.git`, `dist` y logs activos.

## Estado Inicial

Antes de levantar servidores manualmente:

- frontend `8001`: no respondia.
- backend `9999`: no respondia.
- `/api/status`: no respondia.
- `/api/model-status`: no respondia.
- `/api/brain/status`: no respondia.
- `/api/security/status`: no respondia.
- `hola` directo desde `handleAesterChat`: OK, local, 31 ms, modelo `aester-ultra-fast-local`.

Despues de iniciar backend y frontend con los scripts existentes:

- frontend `8001`: HTTP 200, 1518 ms.
- backend `9999`: HTTP 200, 218 ms.
- `/api/status`: HTTP 200, 159 ms.
- `/api/model-status`: HTTP 200, 199 ms.
- `/api/brain/status`: HTTP 200, 183 ms.
- `/api/security/status`: HTTP 200, 108 ms.
- `hola`: OK, local, 24 ms, modelo `aester-ultra-fast-local`.

## Diagnostico Preliminar

La app no estaba levantada al inicio de la fase, pero el core local respondia. El bloqueo persistente no parece nacer en la respuesta ultra rapida local.

Riesgos detectados antes de modificar:

- `src/components/chat.js` enviaba `/api/chat` sin `AbortController`.
- `src/components/chat.js` liberaba `isWaiting` en caminos separados, no en un `finally` unico.
- `src/components/chat.js` dependia de SSE para liberar/renderizar; si el evento final se perdia, quedaba esperando hasta un fallback de 60s.
- `server/aester/ollama.js` tenia `activeGeneration`, pero el `reader` del stream no se cancelaba explicitamente en todos los caminos.
- `server/aester/ollama.js` no exponia un endpoint puro para separar falla de Ollama vs falla de Aester.

## Objetivo De La Correccion

Reducir el camino critico a:

```text
/api/chat
-> ultra fast local si aplica
-> seguridad basica
-> modo estabilizacion
-> safeGenerate()
-> respuesta JSON + SSE
-> cleanup garantizado
```

No se redisenaron vistas, no se tocaron colores, no se tocaron paneles visuales y no se cambio el orbe.
