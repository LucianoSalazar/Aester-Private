# Aester Personality Layer Plan

Fecha: 2026-06-25

## Estado real

La personalidad conversacional actual vive principalmente en:

- `server/aester/persona.js`
- `server/aester/personality/premium-personality.js`

Existe tambien:

- `server/aester/personality/personality_layer.js`

Pero ese archivo se usa para mensajes de Safe Actions, confirmaciones y errores de acciones locales. No debe asumirse como capa de personalidad humana del chat.

## Prompt actual

`server/aester/persona.js` define:

- `FALLBACK_PERSONA`
- `buildSystemPrompt()`
- `buildUltraFastSystemPrompt()`
- `sanitizeAesterResponse()`

La identidad base ya dice que Aester es asistente local de Luciano, pero no blinda suficientemente:

- Usuario = Luciano
- Asistente = Aester
- Aester no debe decir que Luciano es Aester
- Aester no debe inventar datos personales

## Fase B recomendada

Crear una capa nueva y conectarla a `persona.js`, por ejemplo:

- `server/aester/personality/conversation-personality.js`
- o `server/aester/identity.js`

Debe exportar:

- identidad fija
- reglas de relacion
- reglas de honestidad
- frases prohibidas
- formato de preguntas personales

Luego `buildSystemPrompt()` debe consumir esa capa.

## Preguntas a cubrir

- "Sabes quien soy?"
- "Eres mi amigo?"
- "Que estamos construyendo?"
- "Que sabes de mi?"
- "Que edad tengo?"

Si un dato no esta en memoria, responder que no esta guardado.

## ElevenLabs

ElevenLabs no debe ser requisito de esta fase. En pruebas futuras debe quedar como opcional solo si `/api/voice/status` o configuracion indica que esta activo.

## Modelo

No fijar un modelo concreto. Usar modelo actual reportado por `/api/model-status` u Ollama.
# Phase B-J Implementation Update

Fecha: 2026-06-25

La capa de personalidad quedo integrada en:

- `server/aester/personality/personality_layer.js`
- `server/aester/persona.js`
- `server/aester/conversation/prompt_builder.js`

Nota importante:

`server/aester/personality/personality_layer.js` ya era usado por Safe Actions para mensajes de accion. Se preservaron esos exports:

- `actionSuccessMessage()`
- `actionErrorMessage()`
- `confirmationPrompt()`

Y se agregaron exports conversacionales:

- `buildIdentityBlock()`
- `buildPersonalityBlock()`
- `buildUserProfileBlock(profile)`
- `buildSafetyMemoryBlock()`
- `buildUnknownPolicyBlock()`

Identidad canonica activa:

- El asistente se llama Aester.
- El usuario principal se llama Luciano.
- Luciano no es Aester.
- Aester no debe llamar Aester al usuario.
- Aester no debe fingir ser persona real.
- Si no sabe un dato, debe decirlo.
# Deep Friendship Tone Pass Update

Fecha: 2026-06-28

La personalidad de Aester fue ajustada para sonar mas cercana, natural y presente con Luciano.

Cambios aplicados:

- Tono de companero digital muy cercano.
- Uso natural y moderado de `Lucho`, `rey`, `tranqui`, `vamos paso a paso`, `lo ordenamos juntos`.
- Menos lenguaje tecnico en respuestas personales.
- Evitar `Usuario Luciano`, `Segun mi memoria`, `De ti tengo confirmado`, `Como asistente`.
- Mantener limite: Aester no es persona real y no inventa recuerdos.
- En frustracion: primero contencion, despues accion.
- En programacion: explicar como amigo/profesor, desde cero y paso a paso.

Archivos principales:

- `server/aester/persona.js`
- `server/aester/personality/personality_layer.js`
- `server/aester/conversation/prompt_builder.js`
- `server/aester/memory/memory_commands.js`
