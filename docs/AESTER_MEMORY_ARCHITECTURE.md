# Aester Memory Architecture

Fecha: 2026-06-25

## Arquitectura real validada

Aester ya tiene memoria local basica y memoria premium, pero no un Memory Engine humano completo.

## Store actual

Archivo principal:

- `server/aester/memory.js`

Directorio:

- `data/aester/memory`

Categorias actuales:

- `profile`
- `preferences`
- `projects`
- `decisions`
- `active_context`
- `conversation_recent`
- `conversation_summaries`
- `action_history`
- `file_index`
- `knowledge_interests`
- `tool_usage`
- `model_notes`
- `personality_notes`
- `ui_preferences`
- `voice_preferences`
- `memory_index`

## Memoria premium actual

Archivo:

- `server/aester/memory/premium-memory.js`

Archivo de datos:

- `data/aester/memory/premium_memory.json`

Usa `flexsearch` para busqueda local. No es vector DB.

## Inyeccion actual al prompt

- `buildPromptContext()` arma memoria compacta.
- `recall_context_for_prompt()` arma memoria premium.
- `server/aester/core.js` combina ambas antes de llamar a `buildSystemPrompt()`.
- `server/aester/persona.js` inserta el contexto en el system prompt.

## Escritura actual

- `maybeCaptureMemory()` guarda solo frases explicitas como "recuerda", "no olvides", "prefiero".
- `rememberPreference()` guarda preferencias.
- `rememberDecision()` guarda decisiones.
- `addConversationTurn()` guarda turnos recientes.

## Correccion UA

En los planes y pruebas, usar:

- UA / Universidad Autonoma de Chile

## Modelo en pruebas

No fijar un modelo concreto. Las pruebas deben usar:

- modelo actual reportado por `GET /api/model-status`
- o modelo actual disponible en Ollama

## Perfil personal

Si `data/aester/memory/profile.json` no contiene edad o fecha de nacimiento, Aester debe responder que no tiene ese dato. No debe inferir ni inventar edad.

## Fase B recomendada

Agregar capas sin romper el store actual:

1. `identity` para identidad fija Usuario/Asistente.
2. `memory_store` sobre `server/aester/memory.js`.
3. `memory_retriever` sobre `buildPromptContext()` y premium memory.
4. `memory_writer` con reglas explicitas y seguridad.
5. `memory_commands` en router/core.
6. `prompt_builder` integrado con `server/aester/persona.js`.

## Archivos que no deben modificarse para memoria

- `src/core/scene.js`
- `style.css`
- `desktop_app/voice/*` salvo tests de integracion futuros
- `server/aester/ollama.js` salvo que una fase posterior justifique cambios con pruebas
- `server/routes/llm-raw.js`
# Phase B-J Implementation Update

Fecha: 2026-06-25

La implementacion real ya vive en las rutas confirmadas del repositorio:

- Store estructurado: `server/aester/memory/memory_store.js`
- Working memory: `server/aester/memory/working_memory.js`
- Retriever: `server/aester/memory/memory_retriever.js`
- Writer: `server/aester/memory/memory_writer.js`
- Comandos naturales: `server/aester/memory/memory_commands.js`
- Integracion con chat: `server/aester/core.js`
- Endpoints: `server/routes/memory.js`

Almacenamiento elegido: JSONL local, no SQLite. Esto evita dependencias nuevas y reduce riesgo.

Archivos de datos:

- `data/aester/memory/facts.jsonl`
- `data/aester/memory/events.jsonl`
- `data/aester/memory/working.json`
- `data/aester/memory/profile.json`

Reglas activas:

- Maximo 3 a 7 recuerdos relevantes por prompt.
- No guardar secretos.
- No guardar datos sensibles sin confirmacion.
- No inventar recuerdos.
- No meter toda la memoria en cada prompt.
- Si retrieval falla, `/api/chat` continua sin bloquearse.
