# Changelog: routing Aester → n8n

## Cambios

- `server/aester/actions/action-registry.js`
  - Registro canónico de integraciones y aliases.
  - Extracción de parámetros para clima, Docs, Gmail y Calendar.
  - Generación y conservación de `request_id`.
- `server/aester/brain/router.js`
  - Prioridad determinista de integraciones antes del router general.
  - Log seguro `ROUTER_DECISION`.
- `server/aester/tools/n8n_web_search.js`
  - Web Search deja de interceptar herramientas especializadas.
- `server/routes/chat.js`
  - Las integraciones usan el flujo local real aunque el gateway esté listo.
  - La respuesta expone `ok`, `action`, `request_id` y `http_status` reales sin cambiar la UI.
- `server/aester/core.js`
  - `n8n_action` se ejecuta antes de estabilización/LLM.
  - Se conserva proveedor y estado lógico; fallo no equivale a fallback local.
- `server/aester/tools.js`
  - `n8n_action` delega la seguridad al cliente canónico.
  - Traducción honesta de clima, 503 de Google y n8n offline.
  - Log seguro `TOOL_FALLBACK`; no se crea fallback local automático.
- `server/aester/n8n-client.js`
  - Clima permitido sin confirmación; acciones sensibles mantienen contrato.
  - Logs `N8N_DISPATCH` y `N8N_RESPONSE`.
  - Conservación de `request_id` y `http_status` en éxito, error y timeout.
- `server/aester/tests/aester_n8n_routing.test.js`
  - Clasificación, exclusión Web Search, contrato HTTP simulado y flujo completo de chat.

## No modificado

- Workflows y base de n8n.
- Credenciales o secretos.
- UI, estilos, voz/TTS, Ollama, FAST/SMART y personalidad.
