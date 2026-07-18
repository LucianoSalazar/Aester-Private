# Informe de pruebas: routing Aester → n8n

Fecha de ejecución: 2026-07-11/12, America/Santiago.  
Entorno: Aester `localhost:9999`, n8n `localhost:5678`, backend cargado con `.env`.

## Pruebas automatizadas

| Prueba | Resultado |
|---|---|
| `node server/aester/tests/aester_n8n_routing.test.js` | PASS |
| `node server/aester/tests/safe_actions.test.js` | PASS |
| `node server/aester/tests/web_search_routing.test.js` | PASS |
| `node server/aester/tests/chat_web_search_integration.test.js` | PASS |
| `node server/aester/tests/fast_decision.test.js` | PASS, 8/8 |

Cobertura específica: cinco frases de clima, Docs, Gmail, Calendar, conversación, Web Search, whitelist, `parameters`, secreto presente como header sin revelar su valor, `request_id`, éxito 200 y error 503 sin fallback local.

## Pruebas reales desde la interfaz

Las seis órdenes se escribieron en el textbox visible `Mensaje para Aester` y se enviaron con el botón `Enviar mensaje`.

| Mensaje | Ruta esperada | Ruta obtenida | Ejecución n8n/local | Acción | Resultado | Estado |
|---|---|---|---|---|---|---|
| Dime el clima actual de Santiago. | n8n | n8n | Main #334 | `weather_request` | 200; 14.5 °C, sensación 13.3 °C, humedad 55% | PASS |
| Crea un documento de Google llamado Aester Routing Test y escribe: prueba de conexión. | n8n | n8n | Main #335 + Google bridge #336 | `google_docs_create` | 503 `INTEGRATION_NOT_CONFIGURED`; sin Markdown local ni falso éxito | PASS routing |
| Prepara un borrador de correo para mi propia cuenta con asunto Aester Routing Test, pero no lo envíes. | n8n | n8n | Main #337 + Google bridge #338 | `gmail_draft` | 503; no envió correo | PASS routing |
| Crea un evento de prueba mañana a las 15:00. | n8n | n8n | Main #339 + Google bridge #340 | `google_calendar_create` | 503; no creó evento ni invitados | PASS routing |
| Busca música para estudiar en YouTube. | local | local | historial local 2026-07-12T02:15:57.548Z | `open_youtube_search` | ejecutado una vez | PASS |
| Busca información reciente sobre una noticia de inteligencia artificial. | Web Search | Web Search | Web Search #341 | `web_search` | resultados públicos reales | PASS |
| Busca Florence and the Machine en Spotify. | local | local | historial local 2026-07-12T02:18:06.927Z | `open_spotify_search` | ejecutado una vez | PASS |

## Observación n8n

| Ejecución | Request ID | Acción / parámetros | Estado HTTP útil | Duración workflow | Duplicados |
|---|---|---|---|---:|---|
| #334 | `398e7633-61c8-4769-8552-72ab6b31b4d3` | `weather_request`, `location=Santiago` | 200 | 2873 ms | 0 |
| #335 | `8d8ef9fe-eca6-4741-847b-deb4808314f2` | `google_docs_create`, título y contenido conservados | 503 | 784 ms | 0 |
| #337 | `6edf2ee8-a493-4210-9b52-7f6c82222421` | `gmail_draft`, destinatario propio, asunto y mensaje conservados | 503 | 208 ms | 0 |
| #339 | `886106c5-bd4b-47ab-970f-5854a86a9957` | `google_calendar_create`, resumen/start/end conservados | 503 | 1134 ms | 0 |
| #341 | `7899d278-7622-4024-a469-714fcce7dcd9` | Web Search, query conservada | 200 | 2012 ms | 0 |

Nota: n8n marca #335/#337/#339 como workflow `success` porque el workflow respondió deliberadamente por su nodo HTTP 503; los subworkflows #336/#338/#340 registran el fallo OAuth real. La respuesta entregada a Aester conserva 503.

## Validación posterior del estado lógico

Tras corregir la propagación, una petición real adicional de Docs devolvió en `/api/chat`: `ok=false`, `provider=n8n`, `http_status=503`, `action=google_docs_create` y el mismo `request_id` observado en n8n. La UI conserva el mensaje honesto y no se creó copia local.

## Credenciales

Google Docs, Gmail y Calendar continúan pendientes de autorización manual. No se cambiaron credenciales y no se declara Google funcional. El routing sí queda demostrado.
