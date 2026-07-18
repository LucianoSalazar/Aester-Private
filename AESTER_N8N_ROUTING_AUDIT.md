# Auditoría del routing Aester → n8n

Fecha: 2026-07-11 (America/Santiago)  
Rama: `codex/aester-n8n-tool-routing`  
Base de recuperación registrada: `3f700c8` (`docs: document n8n recovery tests and rollback`)  
Workflow canónico: `Aester Main Orchestrator` (`AesterMainOrchestrator_344674767d`)  
Webhook: `POST http://localhost:5678/webhook/aester-action`

## Resultado ejecutivo

El webhook y el workflow no eran la causa. El flujo real de conversación clasificaba y ejecutaba herramientas antes de llegar al cliente canónico de n8n:

1. `server/routes/chat.js` recibe `/api/chat` y decide entre gateway y `handleAesterChat` mediante `shouldUseLocalAester`.
2. `server/aester/core.js` prepara conversación, Web Search y memoria, llama `routeMessage`, y finalmente `runTool`.
3. `server/aester/brain/router.js` delegaba en el router base, pero no tenía una tabla canónica de integraciones externas.
4. `server/aester/tools/n8n_web_search.js::shouldUseWebSearch` reconocía clima como consulta factual/temporal y se ejecutaba antes de la herramienta especializada.
5. Google Workspace se clasificaba como `google_workspace`; `server/aester/tools.js::googleWorkspace` terminaba en `google-tools.js`, cuya ruta de Docs podía crear Markdown local antes de intentar el puente remoto. Esa ruta no llamaba a `callN8nAction`.
6. El guard genérico de `runTool` pedía confirmación para todo nivel 2 antes de que `callN8nAction` aplicara la política específica de cada acción. Clima quedaba bloqueado antes del POST.
7. El resultado de herramienta se envolvía con `ok: true`, aunque n8n hubiera devuelto 503.

## Cadena real corregida

`POST /api/chat` → `shouldUseLocalAester` → `handleAesterChat` → `routeMessage` → `classifyIntegrationAction` → `runTool` → `n8nAction` → `callN8nAction` → webhook canónico → workflow → respuesta HTTP real → texto honesto.

La transcripción de voz usa el mismo endpoint de chat, por lo que recibe el mismo routing cuando entrega texto al backend.

## Evidencia de código

- `server/routes/chat.js:98-116`: selección del flujo local; la integración especializada fuerza el router real de Aester aunque el gateway esté disponible.
- `server/aester/actions/action-registry.js:13-43`: registro único de clima, Docs, Gmail y Calendar.
- `server/aester/actions/action-registry.js:140-180`: clasificación determinista, parámetros y `request_id`.
- `server/aester/brain/router.js:132-143`: prioridad de la acción especializada y log seguro `ROUTER_DECISION`.
- `server/aester/tools/n8n_web_search.js:84-89`: Web Search se excluye cuando existe integración especializada.
- `server/aester/core.js:802-807`: `n8n_action` se ejecuta antes de estabilización/LLM y conserva el estado lógico del tool.
- `server/aester/tools.js:106-131`: el guard genérico se omite para `n8n_action`; el cliente n8n mantiene whitelist y confirmación.
- `server/aester/tools.js:442-480`: única llamada a `callN8nAction`, mensajes honestos y `TOOL_FALLBACK` sin contenido privado.
- `server/aester/n8n-client.js:46-139`: whitelist, secreto desde entorno, header, timeout, `action`, `parameters`, `confirmed`, `request_id` y estados reales.

## Respuestas a los puntos de auditoría

| Punto | Hallazgo |
|---|---|
| Receptor del texto | `router.post('/chat')` en `server/routes/chat.js`. |
| Clasificador | Reglas locales: `classifyConversationIntent`, `routeMessage` y ahora `classifyIntegrationAction`. FAST no es necesario para estas integraciones. |
| Conversación vs herramienta | `handleAesterChat` en `server/aester/core.js`; `runTool(route)` solo se usa si el router entrega herramienta. |
| Web vs n8n | Antes, `shouldUseWebSearch` podía ganar por ejecutarse antes. Ahora consulta el registro especializado y cede prioridad. |
| Nombre de acción | El registro usa los nombres ya presentes en el cliente y workflow: `weather_request`, `google_docs_create`, `gmail_draft`, `google_calendar_create`. |
| Construcción de parámetros | Extractores del registro; `callN8nAction` los serializa bajo `parameters`. |
| Llamada esperada | `server/aester/tools.js::n8nAction` → `callN8nAction`. |
| Por qué no se llamó | Clima era interceptado por Web Search; Google usaba el handler local `google_workspace`; el guard podía bloquear antes del cliente. |
| Fallback local prematuro | `google-tools.js` creaba el archivo local dentro de la ruta anterior, antes de la llamada canónica. La nueva ruta no invoca ese handler. |
| Lista incompleta/duplicada | Había whitelist n8n y registros locales, pero no un registro de intención/proveedor para estas cuatro integraciones. |
| Nombres incompatibles | Los nombres canónicos sí existían; faltaba mapear lenguaje natural a ellos en el flujo real. |
| “usando n8n” | Ya no cambia la ubicación extraída ni desvía la intención; clima sigue siendo `weather_request`. |
| FAST | No fue la causa raíz. La regla determinista se evalúa antes y actúa como fallback válido sin cambiar modelo ni personalidad. |
| Prioridad Web Search | Confirmada como causa para clima; corregida en `shouldUseWebSearch`. |
| Offline falso | No se observó. n8n respondió 200/503 reales. |
| Secreto | `N8N_WEBHOOK_SECRET` está presente en `.env`; el backend real inicia con `node --env-file=.env`. El valor nunca se leyó ni registró. |
| Acceso directo/entorno | Los lanzadores usan el proyecto y el backend carga `.env`; no se modificaron. La prueba se hizo con el mismo modo de carga. |
| Bloqueo del cliente | El guard genérico era anterior al cliente; ahora n8n aplica whitelist y política por acción. |
| Errores absorbidos | El 503 se convertía en texto/fallback con estado lógico exitoso. Ahora se conservan `ok: false`, `http_status: 503`, acción y request ID. |
| Mismo cliente | Las pruebas UI y de integración producen logs `N8N_DISPATCH/N8N_RESPONSE` de `server/aester/n8n-client.js`. |

## Tabla canónica

| Intención | Acción | Parámetros | Confirmación | Ruta | Fallback | Estado probado |
|---|---|---|---|---|---|---|
| Clima | `weather_request` | `location` | No | n8n | ninguno | 200, datos reales |
| Crear Google Doc | `google_docs_create` | `title`, `content` | Sí según contrato | n8n | solo ofrecer local después de fallo; no automático | 503 real, sin archivo local |
| Borrador Gmail | `gmail_draft` | `to`, `subject`, `message` | Sí según contrato | n8n | ninguno | 503 real, sin envío |
| Evento Calendar | `google_calendar_create` | `summary`, `description`, `start`, `end` | Sí según contrato | n8n | ninguno | 503 real, sin invitados |
| Buscar YouTube | `open_youtube_search` | `query` | No | local registrada | URL segura | ejecutado una vez |
| Buscar Spotify | `open_spotify_search` | `query` | No | local registrada | URI/URL segura | ejecutado una vez |
| Noticias/información pública | `web_search` | `query` | No | Aester Web Search | respuesta honesta | ejecución n8n Web Search |
| Charla personal | `conversation` | texto | No | conversación | modelo/local según política | no se convierte en tool |

## Límites y seguridad

- No se modificaron workflows, credenciales, interfaz, voz/TTS, Ollama, personalidad ni archivos personales.
- El workflow archivado permanece inactivo y no se creó otro workflow.
- Los logs no contienen secreto, tokens ni cuerpo privado completo.
- Google continúa pendiente de autorización; el 503 es evidencia correcta de routing, no éxito de Google.
