# Aester Memory Phase A Repo Validation

Fecha: 2026-06-25

## Resumen

Se validaron los documentos de arquitectura de memoria/personality/router contra el repositorio real de Aester. No se implemento memoria nueva, no se modifico `/api/chat`, no se modifico `/api/llm-raw`, no se toco `safeGenerate`, no se tocaron orbe, layout, voz, acciones, ElevenLabs ni modelos.

## Rutas reales encontradas

| Elemento | Ruta real |
|---|---|
| Servidor Express | `server/index.js` |
| Montaje `/api/chat` | `server/index.js` con `app.use('/api', chatRoutes)` |
| Endpoint `/api/chat` | `server/routes/chat.js` |
| Endpoint `/api/chat/upload` | `server/routes/chat.js` |
| Nucleo conversacional | `server/aester/core.js` |
| Endpoint `/api/llm-raw` | `server/routes/llm-raw.js` |
| `safeGenerate` | `server/aester/ollama.js` |
| `generateWithFallback` | `server/aester/ollama.js` |
| Config Ollama/modelos | `server/aester/ollama.js` y `server/aester/config/models.json` |
| System prompt | `server/aester/persona.js` |
| Memoria compacta | `server/aester/memory.js` |
| Memoria premium | `server/aester/memory/premium-memory.js` |
| Router base | `server/aester/router.js` |
| Router premium | `server/aester/brain/router.js` |
| Multi-Brain | `server/aester/brain/multi_brain.js` |
| Modelo/status | `server/routes/status.js` y `server/aester/core.js` |
| Voz desktop hacia chat | `desktop_app/voice/voice_engine.py` |

## Flujo conversacional real

`/api/chat` entra por `server/routes/chat.js`, llama `handleAesterChat()` en `server/aester/core.js`, pasa por respuestas ultra fast, seguridad, Safe Actions, router, memoria, prompt, Multi-Brain y finalmente `generateWithFallback()`/`safeGenerate()` en `server/aester/ollama.js`.

## Diferencias frente a la propuesta de Claude

- No existe `server/aester/safeGenerate.js`; `safeGenerate()` vive dentro de `server/aester/ollama.js`.
- El endpoint raw no vive en `server/routes/llm.js`; vive en `server/routes/llm-raw.js`.
- El archivo de prompt no es `personality.js`; el prompt actual vive en `server/aester/persona.js`.
- `server/aester/personality/personality_layer.js` existe, pero es de Safe Actions, no de personalidad conversacional humana.
- Multi-Brain real vive en `server/aester/brain/multi_brain.js`, no en `multiBrain.js`.
- Python desktop no decide el chat; solo puede mandar transcripciones a `/api/chat`.

## Documentos corregidos

- `docs/AESTER_CURRENT_CONVERSATIONAL_FLOW_AUDIT.md`
- `docs/AESTER_MEMORY_AND_HUMAN_CONVERSATION_ENGINE_GUIDE.md`
- `docs/AESTER_MEMORY_ARCHITECTURE.md`
- `docs/AESTER_CONVERSATIONAL_ROUTER_PLAN.md`
- `docs/AESTER_PERSONALITY_LAYER_PLAN.md`
- `docs/AESTER_MEMORY_TEST_PLAN.md`
- `docs/AESTER_MEMORY_PHASE_A_REPO_VALIDATION.md`

## Que no se implemento

- No se creo memoria nueva.
- No se creo router nuevo.
- No se cambio personalidad runtime.
- No se cambio `/api/chat`.
- No se cambio `/api/llm-raw`.
- No se cambio `safeGenerate`.
- No se tocaron modelos, voz, acciones, UI, orbe ni layout.

## Riesgos detectados

- Ultra Fast Mode puede responder antes de que la identidad/prompt fuerte participe.
- Las preguntas personales no tienen ruta dedicada.
- La memoria existe, pero aun no modela identidad humana robusta.
- La capa `personality_layer.js` puede confundirse por nombre, pero hoy pertenece a acciones.
- Si Fase B implementa memoria fuera de `server/aester/core.js` y `server/aester/persona.js`, puede quedar desconectada.

## Proxima fase recomendada

Fase B debe ser pequena y conectada al flujo real:

1. Crear capa de identidad o personalidad conversacional.
2. Hacer que `persona.js` consuma esa capa.
3. Agregar intents personales en `brain/router.js`.
4. Ajustar `core.js` para evitar Ultra Fast en preguntas de identidad/memoria.
5. Extender `memory.js` sin reemplazar el store actual.
6. Ejecutar Suite 0 antes y despues.

## Archivos que se deben tocar en Fase B

- `server/aester/persona.js`
- `server/aester/core.js`
- `server/aester/brain/router.js`
- `server/aester/router.js` si el router base necesita intents
- `server/aester/memory.js`
- `server/aester/memory/premium-memory.js`
- nuevo archivo posible: `server/aester/identity.js`
- nuevo archivo posible: `server/aester/personality/conversation-personality.js`
- docs y tests especificos de memoria

## Archivos que NO se deben tocar en Fase B salvo justificacion explicita

- `server/aester/ollama.js`
- `server/routes/llm-raw.js`
- `src/core/scene.js`
- `style.css`
- `desktop_app/voice/*`
- `server/aester/actions/*`
- modelos/configuracion de Ollama salvo lectura de estado

## Suite 0 ejecutada en Phase A

Ver `AESTER_MEMORY_TEST_PLAN.md`. Esta fase requiere solo confirmar que el sistema no se rompio tras cambios documentales.
