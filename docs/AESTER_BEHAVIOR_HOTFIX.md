# Aester Behavior Hotfix

Fecha logica del checkpoint: 20260703-145543
Fecha real de ejecucion: 2026-07-04

## Alcance

Este hotfix corrige comportamiento del cerebro base sin tocar UI, Desktop, CSS, Vite, n8n workflows, Google Cloud, credenciales, modelos ni datos de Finance.

## Bug: capabilities

Causa:
- La frase "que puedes hacer" podia caer en un fallback corto/local o seguir a rutas generales sin una intencion cognitiva estable.
- El fallback observado "completa la tarea solicitada" era una respuesta generica insuficiente para una pregunta de capacidades.

Cambio:
- `detectCognitiveIntent()` ahora reconoce `capabilities` para preguntas como "que puedes hacer", "que sabes hacer", "quien eres", "para que sirves" y "ayudame".
- `prepareAesterBrainContext()` devuelve una respuesta local calida, realista y con limites.
- `localFastReply()` usa la misma respuesta para el modo rapido.

Resultado esperado:
- Aester explica capacidades reales: conversacion, programacion de Aester, memoria confirmada, tareas, Finance, Drive, Docs, Calendar, reportajes, textos y Web Search cuando este disponible.
- Aester no promete Gmail funcional ni acciones delicadas sin confirmacion.

## Bug: Web Search / noticias en bucle

Causa probable:
- El resultado de Web Search podia quedar sin una marca explicita de "respuesta final", lo que facilita reentrada por capas externas como Telegram/n8n/TTS si vuelven a reenviar el texto.
- El loop tambien puede existir fuera del backend, especialmente en n8n/Telegram, pero esos archivos no se tocaron.

Cambio:
- `finishWebSearchLocalReply()` ahora marca cada respuesta web con:
  - `webSearchHandled: true`
  - `toolCallCompleted: "web_search"`
  - `requestId`
- Se agrego un guard temporal por query identica durante 15 segundos para evitar busquedas duplicadas en la misma ejecucion del backend.
- El resultado web se devuelve como respuesta final local y no se reinyecta al contexto cognitivo como nuevo input.

## No Interceptar Herramientas

Cambio:
- La respuesta directa cognitiva sigue bloqueada para Finance, Google Workspace y Web Search.
- Los comandos de memoria se saltan cuando el mensaje ya fue detectado como Finance, Google Workspace o Web Search.

Routing esperado:
- "Aester, cuanto he gastado hoy" -> Finance.
- "Aester, abre Finance" -> Finance.
- "busca noticias de Chile hoy" -> Web Search.
- "busca en Drive trasplantes" -> Google Workspace/Drive.
- "hola" -> chat normal.

## Instruccion Exacta

Se conserva la regla:

`responde solo con listo` -> `listo`

Sin saludo, personalidad, emoji ni explicacion.

## Archivos Tocados

- `server/aester/core.js`
- `server/aester/cognition/context-retriever.js`
- `server/aester/cognition/cognitive-adapter.js`
- `server/aester/cognition/run-cognition-tests.js`
- `server/aester/finance/finance-config.js`
- `server/aester/finance/finance-tools.js`
- `server/routes/finance.js`
- `docs/AESTER_BEHAVIOR_HOTFIX.md`
- `docs/AESTER_FINANCE_LINKS.md`
- `docs/AESTER_FINANCE_APP_INTEGRATION.md`

## Pruebas

Ejecutadas:
- `node --check server/aester/core.js`
- `node --check server/aester/cognition/context-retriever.js`
- `node --check server/aester/cognition/cognitive-adapter.js`
- `node --check server/aester/finance/finance-tools.js`
- `node --check server/aester/finance/finance-config.js`
- `node --check server/routes/finance.js`
- `node server/aester/personality/run-personality-tests.js`
- `node server/aester/cognition/run-cognition-tests.js`
- `node server/aester/tests/finance_tools.test.js`
- Prueba directa de `handleAesterChat()` con Web Search simulado.
- Instancia temporal en `PORT=9998`, `SERVE_STATIC=false`, `GATEWAY_ENABLED=false`, `AESTER_N8N_WEB_SEARCH_ENABLED=false` y store Finance temporal.
- `GET /api/finance/status` en `9998`: link web nuevo, link mobile nuevo/fallback, `mobileReady: true`, `mobileUsesFallback: true`.
- `POST /api/chat` en `9998`: capabilities, self intro, exact `listo`, Finance web, Finance mobile, saludo, gasto con store temporal, resumen con store temporal, bloqueo Drive destructivo y Web Search deshabilitado con respuesta final.
- Doble `POST /api/chat` inmediato para Web Search en `9998`: segunda respuesta bloqueada por dedupe con el mismo `requestId`.

Pendiente/condicional:
- Reiniciar el proceso vivo en `9999`, porque durante la verificacion inicial seguia cargando codigo anterior y devolvia el link viejo en `/api/finance/status`.
- Telegram no debe probarse si implica tocar n8n o disparar workflows activos sin confirmacion.

## Rollback

Checkpoint:
- `D:\Aester\backup_behavior_finance_hotfix_20260703-145543`

Rollback:
1. Restaurar los backups individuales desde el checkpoint.
2. Si falla Finance, restaurar `finance-tools.js` y `server/routes/finance.js`.
3. Si falla cognition, usar `AESTER_COGNITION_ENABLED=false`.
4. No borrar `finance_store.json`.
5. No borrar modulos creados.
