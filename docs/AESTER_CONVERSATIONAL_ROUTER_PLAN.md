# Aester Conversational Router Plan

Fecha: 2026-06-25

## Estado real

El router conversacional real usado por `/api/chat` es:

- `server/aester/brain/router.js`

Ese archivo envuelve el router estable:

- `server/aester/router.js`

La seleccion de cerebro/modelo vive en:

- `server/aester/brain/multi_brain.js`

## Flujo actual

1. `server/aester/core.js` recibe el mensaje.
2. Safe Actions naturales se detectan antes del router con `server/aester/actions/chat_action_intent.js`.
3. Si no hay accion segura, `routeMessage()` de `server/aester/brain/router.js` clasifica intencion/modo.
4. `server/aester/brain/router.js` llama a `server/aester/router.js` como base.
5. `selectBrain()` en `server/aester/brain/multi_brain.js` elige brain/modelo.

## Riesgos actuales del router

- Preguntas personales profundas pueden caer como `chat` normal.
- Ultra Fast Mode puede contestar antes del prompt de identidad.
- Hay rutas de memoria existentes, pero no comandos humanos robustos.
- Acciones musicales/Word ya tienen detector seguro separado y no deben mezclarse con memoria.

## Plan Fase B

Agregar una capa de intentos personales antes del LLM, pero despues de seguridad:

- `identity_question`
- `relationship_question`
- `project_context_question`
- `memory_command`
- `memory_correction`
- `preference_update`

Ruta recomendada:

- crear o extender en `server/aester/brain/router.js`
- mantener `server/aester/router.js` como router base
- manejar respuestas en `server/aester/core.js`

## No hacer en Fase B

- No convertir `/api/chat` en agente libre.
- No ejecutar herramientas peligrosas desde LLM.
- No tocar `safeGenerate`.
- No cambiar modelos por defecto.
- No tocar orbe/layout/voz.

## Word y acciones

El test de Word debe usar comando real ya implementado:

`crea un Word que diga: Este documento fue creado por Aester`

No usar comandos abstractos no soportados.
# Phase B-J Implementation Update

Fecha: 2026-06-25

El router conversacional quedo implementado en:

`server/aester/conversation/intent_router.js`

Clasifica:

- `basic_greeting`
- `quick_reply`
- `deep_conversation`
- `personal_identity`
- `relationship_question`
- `emotional_support`
- `project_aester`
- `technical_programming`
- `academic_writing`
- `journalism_work`
- `memory_command`
- `app_action`
- `file_action`
- `unsafe_action`
- `unknown`

Regla aplicada:

Las preguntas de identidad, relacion, proyecto y memoria no pasan por Ultra Fast simple. Ejemplos:

- `sabes quien soy`
- `que sabes de mi`
- `eres mi amigo`
- `que eres para mi`
- `que estamos construyendo`
- `que estabamos haciendo`

Safe Actions se mantienen antes del flujo de memoria en `server/aester/core.js`, por eso Word, Spotify y YouTube conservan prioridad.
