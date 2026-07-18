# Aester Current Conversational Flow Audit

Fecha: 2026-06-25

## Estado

Documento corregido contra el repositorio real. Todos los marcadores pendientes fueron reemplazados por rutas verificadas.

## Backend real

El backend conversacional real es Node.js con Express.

- Servidor principal: `server/index.js`
- Montaje de rutas: `server/index.js`
- Endpoint principal de chat: `server/routes/chat.js`
- Endpoint raw LLM: `server/routes/llm-raw.js`
- Nucleo conversacional local: `server/aester/core.js`
- Generacion Ollama segura: `server/aester/ollama.js`
- Prompt/persona actual: `server/aester/persona.js`

Python no es el backend conversacional principal. `desktop_app/` envuelve la UI, permisos, ventana desktop y voz nativa. Cuando la voz nativa necesita responder, envia texto al backend Node en `/api/chat`.

## Flujo real de /api/chat

1. Frontend llama `POST /api/chat`.
2. Ruta real: `server/routes/chat.js`.
3. `sendLocal()` llama `handleAesterChat()` desde `server/aester/core.js`.
4. `handleAesterChat()` aplica respuestas ultra rapidas locales cuando corresponde.
5. Luego aplica seguridad de prompt.
6. Luego detecta Safe Actions simples mediante `server/aester/actions/chat_action_intent.js`.
7. Luego usa router conversacional real: `server/aester/brain/router.js`, que envuelve `server/aester/router.js`.
8. Carga memoria compacta desde `server/aester/memory.js` y memoria premium desde `server/aester/memory/premium-memory.js` si corresponde.
9. Arma el system prompt en `server/aester/persona.js`.
10. Elige cerebro/modelo con `server/aester/brain/multi_brain.js`.
11. Genera con `generateWithFallback()` en `server/aester/ollama.js`.
12. `generateWithFallback()` usa `safeGenerate()` como camino real hacia Ollama.

## Flujo real de /api/llm-raw

- Ruta real: `server/routes/llm-raw.js`
- Montaje: `server/index.js`
- Funcion de generacion usada: `safeGenerate()` desde `server/aester/ollama.js`
- `system` usado por este endpoint: string vacio
- Modelo por defecto: `getOllamaConfig().default_model`, normalmente `qwen2.5:1.5b` o el valor de `AESTER_DEFAULT_MODEL`

## safeGenerate real

No existe `server/aester/safeGenerate.js`.

La funcion real vive en:

- `server/aester/ollama.js`

Funciones relacionadas:

- `safeGenerate()`
- `generateWithFallback()`
- `getOllamaConfig()`
- `candidateModels()`
- `ollamaHealth()`

`safeGenerate()` maneja AbortController, timeout duro, streaming, reader cleanup, estado busy y logs de estabilidad.

## Prompt actual

El prompt base se arma en:

- `server/aester/persona.js`

Funciones:

- `buildSystemPrompt(memoryContext, mode, voiceMode)`
- `buildUltraFastSystemPrompt(memoryContext)`
- `sanitizeAesterResponse(text)`

El contexto de memoria que entra al prompt se arma en:

- `server/aester/memory.js`, funcion `buildPromptContext()`
- `server/aester/memory/premium-memory.js`, funcion `recall_context_for_prompt()`

## Modelo y Multi-Brain

La seleccion de cerebro/modelo esta en:

- `server/aester/brain/multi_brain.js`
- Configuracion: `server/aester/config/models.json`

Funciones clave:

- `classifyBrain()`
- `selectBrain()`
- `resolveBrain()`
- `ollamaConfigForBrain()`

El estado de modelo expuesto por API vive en:

- `server/routes/status.js`, endpoint `GET /api/model-status`
- `server/aester/core.js`, funcion `localModelStatus()`

## Fallbacks reales

Fallbacks principales:

- Respuestas ultra rapidas locales: `localFastReply()` en `server/aester/core.js`.
- Fallback por error de Ollama: `fallbackForOllamaError()` en `server/aester/core.js`.
- Fallback local-only y busy: `server/aester/ollama.js`.
- Fallback de modelo: `generateWithFallback()` en `server/aester/ollama.js`.

No se encontro un fallback literal central que responda siempre `Entiendo`. Si aparece una respuesta generica tipo "Entiendo", debe investigarse como salida del modelo o de ramas locales especificas, no como archivo `safeGenerate.js` separado.

## Diagnostico principal

El problema conversacional no parece estar en el endpoint. El flujo tecnico esta conectado. El problema probable esta en:

- Ultra Fast Mode responde antes de que el prompt/persona fuerte participe.
- La identidad Usuario-Luciano vs Asistente-Aester no esta blindada con una capa dedicada.
- El prompt actual tiene identidad base, pero no tiene reglas conversacionales especificas para preguntas personales profundas.
- La memoria existe, pero no es aun un Memory Engine humano robusto con perfil, eventos, comandos y recuperacion semantica controlada.

## Archivos que no se tocaron en esta fase

- `server/routes/chat.js`
- `server/routes/llm-raw.js`
- `server/aester/ollama.js`
- `server/aester/core.js`
- `server/aester/persona.js`
- UI, voz, acciones, modelos y orbe
