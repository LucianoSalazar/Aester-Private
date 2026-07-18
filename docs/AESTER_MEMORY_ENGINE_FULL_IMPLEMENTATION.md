# Aester Memory + Human Conversation Engine

Fecha: 2026-06-25

Checkpoint principal:

`C:\Users\salaz\OneDrive\Desktop\Aester-checkpoints\Aester-Memory-Human-Conversation-Full-20260625-221223-source.zip`

## Objetivo

Implementar identidad, memoria local, continuidad conversacional y personalidad humana de Aester sin tocar orbe, layout, voz, Safe Actions, Music Control, modelos, `/api/llm-raw` ni `safeGenerate`.

## Archivos creados

- `server/aester/conversation/intent_router.js`
- `server/aester/conversation/prompt_builder.js`
- `server/aester/memory/memory_store.js`
- `server/aester/memory/working_memory.js`
- `server/aester/memory/memory_retriever.js`
- `server/aester/memory/memory_writer.js`
- `server/aester/memory/memory_commands.js`
- `server/aester/tests/conversation_identity.test.js`
- `server/aester/tests/memory_engine.test.js`
- `server/aester/tests/memory_commands.test.js`
- `server/aester/tests/conversation_regression.test.js`
- `docs/AESTER_MEMORY_ENGINE_FULL_IMPLEMENTATION.md`
- `docs/AESTER_MEMORY_PHASE_B_TO_J_IMPLEMENTATION_REPORT.md`

## Archivos modificados

- `data/aester/memory/profile.json`
- `server/aester/personality/personality_layer.js`
- `server/aester/persona.js`
- `server/aester/core.js`
- `server/routes/memory.js`
- `docs/AESTER_MEMORY_ARCHITECTURE.md`
- `docs/AESTER_CONVERSATIONAL_ROUTER_PLAN.md`
- `docs/AESTER_PERSONALITY_LAYER_PLAN.md`
- `docs/AESTER_MEMORY_TEST_PLAN.md`

## Flujo de chat

1. `/api/chat` entra por `server/routes/chat.js`.
2. `server/aester/core.js` clasifica la intencion con `conversation/intent_router.js`.
3. Safe Actions se mantienen antes del flujo de memoria para no romper Word, Spotify ni YouTube.
4. Si es una pregunta de identidad, relacion, proyecto o memoria, Aester responde localmente con `memory/memory_commands.js`.
5. Si necesita LLM, `conversation/prompt_builder.js` arma el system prompt por capas.
6. `safeGenerate` no se toca: la generacion sigue usando `server/aester/ollama.js`.
7. Despues de responder, el writer puede guardar memoria explicita en background.

## Memoria local

El nuevo store usa JSONL para evitar dependencias nuevas:

- `data/aester/memory/facts.jsonl`
- `data/aester/memory/events.jsonl`
- `data/aester/memory/working.json`

Cada recuerdo estructurado tiene:

```json
{
  "id": "mem-...",
  "type": "user_profile | preference | project | technical | safety | episodic | working",
  "content": "...",
  "summary": "...",
  "source": "user | system | action_log | conversation_summary",
  "confidence": 0.0,
  "importance": 0.0,
  "created_at": "...",
  "updated_at": "...",
  "expires_at": null,
  "tags": [],
  "sensitive": false,
  "active": true
}
```

## Endpoints

- `GET /api/memory/status`
- `GET /api/memory/profile`
- `GET /api/memory/search?q=...`
- `GET /api/memory/list`
- `POST /api/memory/add`
- `POST /api/memory/update`
- `POST /api/memory/forget`
- `GET /api/memory/export`

Las rutas antiguas `/api/memory`, `/api/memory/raw` y `/api/memory/search` se preservan. `/api/memory/raw` sigue protegido por `AESTER_ALLOW_RAW_MEMORY=true`.

## Politica anti-invencion

Aester no inventa datos no confirmados. Si Luciano pregunta por direccion, edad, fecha de nacimiento, salud, familia, cancion favorita o algo de ayer sin registro confirmado, responde que no tiene ese dato.

## Como borrar memoria

Por chat:

- `olvida que trabajo mejor con pasos simples`
- `borra recuerdos temporales`

Por API:

```powershell
Invoke-RestMethod http://localhost:9999/api/memory/forget -Method Post -ContentType 'application/json' -Body '{"query":"trabajo mejor con pasos simples"}'
```

## Rollback

1. Cerrar backend/frontend de Aester.
2. Restaurar desde el checkpoint indicado arriba.
3. Si solo se quiere desactivar la memoria nueva, revertir los cambios de:
   - `server/aester/core.js`
   - `server/routes/memory.js`
   - `server/aester/conversation/*`
   - `server/aester/memory/memory_*.js`

## Limitaciones

- No se implemento SQLite para evitar dependencias y riesgo.
- El writer guarda solo frases explicitas de memoria.
- Los datos sensibles requieren confirmacion y los secretos se bloquean.
# Deep Friendship Tone Pass Update

Fecha: 2026-06-28

Se aplico un pase de tono profundo sobre la capa de memoria/persona para que Aester no responda como ficha tecnica cuando usa recuerdos.

Cambios relevantes:

- `Sabes quien soy?` ahora responde en prosa cercana y no como lista de confirmaciones.
- `Que recuerdas de mi?` muestra solo lo relevante salvo que Luciano pida memoria completa.
- `Eres mi amigo?` conserva el limite de no ser persona real, pero responde con cercania.
- `Que estamos construyendo?` presenta Aester como proyecto acompanante, no solo como app local.
- Se mantiene la politica anti-invencion y el bloqueo de datos sensibles.
