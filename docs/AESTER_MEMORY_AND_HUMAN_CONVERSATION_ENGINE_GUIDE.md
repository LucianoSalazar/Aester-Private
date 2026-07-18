# Aester Memory And Human Conversation Engine Guide

Fecha: 2026-06-25

## Proposito

Guia corregida para una futura Fase B. Esta fase no implementa memoria nueva. Solo define donde debe integrarse para no quedar desconectada del cerebro real de Aester.

## Principio central

El Memory Engine debe conectarse al flujo real:

`server/routes/chat.js` -> `server/aester/core.js` -> router -> memoria -> prompt -> `generateWithFallback()` -> `safeGenerate()`

No debe crearse una ruta paralela ni un backend separado para conversacion.

## Componentes reales existentes

- Memoria JSON actual: `server/aester/memory.js`
- Directorio de datos: `data/aester/memory`
- Memoria premium FlexSearch: `server/aester/memory/premium-memory.js`
- Prompt base: `server/aester/persona.js`
- Router estable: `server/aester/router.js`
- Router premium: `server/aester/brain/router.js`
- Multi-Brain: `server/aester/brain/multi_brain.js`
- Nucleo de chat: `server/aester/core.js`

## Donde debe vivir cada pieza futura

| Pieza | Ruta recomendada | Motivo |
|---|---|---|
| `identity` | `server/aester/identity.js` o `server/aester/personality/identity.js` | Debe alimentar `persona.js` y `core.js`, no la UI. |
| `personality_layer` conversacional | `server/aester/personality/conversation-personality.js` | No usar `server/aester/personality/personality_layer.js` porque hoy es para mensajes de acciones. |
| `prompt_builder` | extender `server/aester/persona.js` o crear `server/aester/prompt_builder.js` importado por `persona.js` | El prompt real se arma ahi. |
| `intent_router` | extender `server/aester/brain/router.js` y, si hace falta, `server/aester/router.js` | Ese es el router real usado por `core.js`. |
| `memory_store` | extender `server/aester/memory.js` y datos en `data/aester/memory` | Ya existe store JSON estable. |
| `memory_retriever` | extender `buildPromptContext()` y `server/aester/memory/premium-memory.js` | Ya se inyecta al prompt desde ahi. |
| `memory_writer` | extender `maybeCaptureMemory()`, `rememberPreference()`, `rememberDecision()` y premium saves | Ya existe guardado seguro. |
| `memory_commands` | extender rutas de intent en `server/aester/router.js` y handlers en `server/aester/core.js` | Los comandos actuales ya pasan por esa ruta. |
| `memory_routes` | `server/routes/memory.js` solo para lectura/admin API, no para chat normal | Ya esta montado en `server/index.js`. |

## Reglas de identidad

Fase B debe blindar:

- Usuario: Luciano.
- Asistente: Aester.
- Aester no debe responder que el usuario es Aester.
- Si no sabe un dato personal, debe decirlo honestamente.
- Si no hay edad o fecha de nacimiento en perfil, no debe inventar edad.

## Reglas de inyeccion

La memoria debe entrar por:

- `buildPromptContext()` en `server/aester/memory.js`
- `recall_context_for_prompt()` en `server/aester/memory/premium-memory.js`
- `buildSystemPrompt()` en `server/aester/persona.js`

No debe insertarse directamente en `server/routes/chat.js`.

## Riesgo actual

Ultra Fast Mode puede responder antes de construir prompt completo. Fase B debe decidir que preguntas personales como "sabes quien soy", "eres mi amigo" y "que estamos construyendo" no usen respuesta ultra fast generica si requieren identidad/memoria.

## No implementar aun

No crear base vectorial, no cambiar `/api/chat`, no tocar `safeGenerate`, no cambiar modelos, no modificar voz ni acciones en esta fase.
