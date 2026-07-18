# Aester Cognitive Loop

Fecha: 2026-07-03

## Objetivo

Entrega 2 crea una capa cognitiva aislada para preparar contexto, personalidad y seguridad sin tocar el chat principal. No llama al modelo, no ejecuta herramientas y no modifica `/api/chat`.

## Arquitectura

Flujo:

1. Recibe mensaje.
2. Detecta intencion aproximada.
3. Detecta proyecto y herramienta relacionados.
4. Recupera memoria relevante desde `memory-base`.
5. Evalua safety rules.
6. Decide si responder, preguntar, sugerir memoria o bloquear.
7. Construye objeto de prompt context.
8. Aplica personalidad estable a una respuesta borrador.
9. No ejecuta herramientas reales.

## Recuperacion Selectiva

La capa no mete toda la memoria al prompt.

- Saludo casual: solo personalidad base.
- Proyecto Aester: memoria de proyecto y estado de proyecto relacionado.
- Gmail: safety rule Gmail y tool state Gmail.
- Calendar: safety Calendar y tool state Calendar.
- Drive: safety Drive y tool state Drive; knowledge solo si el usuario pide conocimiento/documentos.
- Finance: tool state Finance; no duplica gastos.
- Preguntas emocionales: personalidad y limites emocionales; no memoria permanente.
- "Que falta": project state y tool state resumidos.

## Prompt Context Builder

`server/aester/cognition/prompt-context-builder.js` produce:

```json
{
  "userId": "luciano",
  "message": "...",
  "detectedIntent": "...",
  "relatedProject": "...",
  "relatedTool": "...",
  "personalityContext": "...",
  "relevantMemories": [],
  "projectState": [],
  "toolState": [],
  "safetyRules": [],
  "memorySuggestions": [],
  "shouldAskClarification": false,
  "riskLevel": "low"
}
```

## Safety Evaluation

Reglas principales:

- Gmail no envia sin confirmacion explicita y datos completos.
- Calendar no crea eventos masivos sin confirmacion.
- Drive no borra, mueve, comparte ni cambia permisos sin confirmacion.
- Finance no borra gastos sin confirmacion y no guarda gastos como memoria cognitiva.
- Memoria no guarda secretos, tokens, credenciales, emociones pasajeras ni frases casuales.

## Adaptador Futuro

`server/aester/cognition/cognitive-adapter.js` expone:

- `prepareCognitiveContextForChat(message, options)`
- `applyPersonalityToDraftResponse(draft, context)`
- `evaluateMemorySaveSuggestion(message, context)`
- `evaluateSafetyBeforeAction(action, context)`

Esto deja lista la integracion futura con `/api/chat`, pero no la conecta.

## No Integrado Todavia

No se modifico:

- `server/routes/chat.js`
- `server/aester/core.js`
- `server/aester/brain/router.js`
- UI/Desktop/CSS/Vite
- n8n
- Google cloud
- Finance
- Web Search

## Pruebas

Ejecutar:

```powershell
node server\aester\personality\run-personality-tests.js
node server\aester\cognition\run-cognition-tests.js
```

Los tests de cognicion usan `test-user-cognition` y stores temporales dentro de `data/aester/test-cognition-temp`.

## Integracion Posterior

La siguiente fase recomendada es Entrega 2.5: conectar el adaptador al flujo de chat solo cuando Luciano confirme que no hay conflicto con los frentes paralelos sobre `chat.js`, `core.js` y routing.

## Integrated With /api/chat

Entrega 2.5 conecta el adaptador en `server/aester/core.js`, dentro de `handleAesterChat()`.

La funcion usada es `prepareAesterBrainContext()`. Si `AESTER_COGNITION_ENABLED` no esta desactivado, prepara un bloque compacto `AESTER COGNITIVE CONTEXT` y lo agrega al contexto que ya llega al prompt. Tambien puede responder localmente cuando el contexto exige safety, pide aclaracion o contiene una pregunta afectiva que debe mantener limites sanos.

La integracion no toca `server/routes/chat.js`, no ejecuta herramientas desde cognicion y no elimina el flujo clasico. Si la cognicion falla, se registra un warning y el chat sigue por el camino anterior.

Rollback rapido:

```powershell
$env:AESTER_COGNITION_ENABLED='false'
```
