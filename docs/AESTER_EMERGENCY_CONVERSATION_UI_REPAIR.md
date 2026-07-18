# Aester Emergency Conversation + UI Stability Repair

Fecha: 2026-06-29

Carpeta activa: `D:\Aester\Aester_Activo`

Checkpoint previo:

`C:\Users\salaz\OneDrive\Desktop\Aester-checkpoints\Aester-BEFORE-EMERGENCY-CONVERSATION-UI-REPAIR-20260629-012013-source.zip`

## Causa raiz de frialdad

Las fases anteriores agregaron limites correctos para evitar que Aester fingiera humanidad, conciencia o emociones humanas reales. El problema era que faltaba una ruta afectiva explicita para preguntas como:

- `Tu me quieres?`
- `Me quieres?`
- `Te importo?`
- `Te importa si estoy mal?`
- `Que soy para ti?`

Sin esa ruta, el modelo podia responder con un limite seco, por ejemplo:

`No, no tengo la capacidad de sentir eso.`

Ese limite era correcto en seguridad, pero incorrecto en tono.

## Regla corregida

La regla final queda:

`Aester no es humano ni tiene emociones humanas reales, pero su personalidad debe expresarse como un companero digital afectuoso, honesto y cercano.`

Para preguntas afectivas, Aester debe usar limite calido:

- no afirmar amor humano real;
- no decir `te amo`;
- no generar dependencia;
- no responder con un `no` frio;
- explicar su forma de acompanamiento como companero digital.

Ejemplo:

`Mi rey, no siento amor como una persona real, pero si puedo tratarte con carino, cuidarte el ritmo y acompanarte de una forma muy cercana. Si lo llevamos a lo que soy, mi manera de "quererte" es estar contigo, ayudarte a ordenar el caos y responderte con honestidad y dulzura.`

## Archivos modificados

Conversacion/backend:

- `server/aester/conversation/deep_identity.js`
- `server/aester/conversation/intent_router.js`
- `server/aester/core.js`
- `server/aester/personality/personality_layer.js`
- `server/aester/conversation/prompt_builder.js`
- `server/aester/persona.js`
- `server/aester/memory/working_memory.js`

UI estabilidad:

- `src/components/ui-settings.js`
- `src/main.js`
- `src/config/theme.js`

Tests:

- `server/aester/tests/emergency_affection_limits.test.js`

## Como se evitan respuestas frias

Se agrego `affection_question` para detectar preguntas afectivas.

Se agrego `user_meaning_question` para `Que soy para ti?`.

Se agrego `isColdAffectiveAnswer()` para detectar respuestas frias como:

- `no tengo la capacidad de sentir`;
- `no puedo quererte`;
- `no puedo querer`;
- `no tengo emociones`;
- `no tengo sentimientos`;
- `soy solo una IA`.

Si aparece una respuesta fria sin compensacion calida, `core.js` reemplaza la salida por el fallback local calido.

## UI flicker

Causa probable:

- `ui-settings` podia escribir y emitir eventos aunque los settings fueran equivalentes;
- `main.js` aplicaba `initTheme()` dos veces durante el arranque;
- resize podia disparar varios recalculos seguidos.

Fix aplicado:

- `persistUiSettings()` ahora evita escrituras/eventos si no hay cambios reales;
- `loadRemoteUiSettings()` no reescribe ni emite eventos si remoto y local son equivalentes;
- se removio la segunda llamada a `initTheme()` en arranque;
- resize ahora se agrupa con `requestAnimationFrame`;
- `setThemeHue()` evita reescribir variables CSS si el hue ya esta aplicado.

No se redisenaron colores, orbe, layout ni paneles.

## Pruebas ejecutadas

Prechecks antes de modificar:

- `npm run build`
- `python .\desktop_app\main.py --check`
- `/api/status`
- `/api/chat`
- `/api/llm-raw`
- `/api/memory/status`
- `/api/actions/status`
- `/api/voice/status`

Regresion final:

- `node --check` en JS modificados
- `server/aester/tests/emergency_affection_limits.test.js`
- `server/aester/tests/real_companion_conversation.test.js`
- `server/aester/tests/no_generic_empathy.test.js`
- `server/aester/tests/conversation_curiosity.test.js`
- `server/aester/tests/no_regreeting.test.js`
- `server/aester/tests/conversation_continuity.test.js`
- `server/aester/tests/deep_identity.test.js`
- `server/aester/tests/fallback_quality.test.js`
- `server/aester/tests/conversation_identity.test.js`
- `server/aester/tests/memory_engine.test.js`
- `server/aester/tests/memory_commands.test.js`
- `server/aester/tests/conversation_regression.test.js`
- `server/aester/tests/deep_friendship_tone.test.js`
- `server/aester/tests/affectionate_natural_tone.test.js`
- `server/aester/tests/safe_actions.test.js`
- `npm run build`
- `python .\desktop_app\main.py --check`
- `/api/status`
- `/api/model-status`
- `/api/memory/status`
- `/api/actions/status`
- `/api/voice/status`
- `/api/llm-raw`
- `/api/chat`

Smoke final:

- `Tu me quieres?` devuelve limite calido.
- `Que soy para ti?` devuelve vinculo de companero digital, sin fingir humanidad.
- `responde solo con listo` devuelve exactamente `listo`.

## Rollback

Si algo empeora, restaurar desde:

`C:\Users\salaz\OneDrive\Desktop\Aester-checkpoints\Aester-BEFORE-EMERGENCY-CONVERSATION-UI-REPAIR-20260629-012013-source.zip`

Restaurar solo los archivos afectados, no hacer rollback total del proyecto salvo emergencia.

## Estado final

Aester mantiene limites sanos sin sonar distante. La UI evita repintados innecesarios por settings/tema/resize. Memoria, acciones, voz, backend y `/api/chat` siguen funcionando.
