# Reparación de memoria — Fase 2: test vs. integración vs. API vs. UI

Fecha: 2026-07-16 (America/Santiago)

## Protección

- Backup previo: `D:\Aester\Backups\memory-repair-fase-2-2026-07-16_163050` (177 archivos, 167.015.583 bytes y bundle Git).
- Rama: `memoria-repair-fase-2-comparison`.

## Secuencia común

Escritura:

`Recuerda durante esta conversación que mi proyecto se llama Proyecto Luna, su fuente principal es Valentina y vence el martes a las 12:00.`

Lectura:

`¿Cuál es la fuente principal y cuándo vence Proyecto Luna?`

## Comparación lado a lado

| Ruta | Entrada real | Identidad/sesión | Escritura observada | Recuperación | Resultado |
|---|---|---|---|---|---|
| A. Unitario | `handleStructuredMemoryTurn()` directo | user/session/conversation/turn explícitos y store temporal aislado | `name`, `primary_source=Valentina`, `deadline=martes 12:00`; scope conversation | Valentina + martes 12:00 | PASS |
| B. Integración | `handleAesterChat()` → router cognitivo → writer | IDs explícitos; `source=integration-test` | los mismos tres hechos | Valentina + martes 12:00 | PASS |
| C. API | `POST /api/chat` en 9999 | IDs explícitos; `source=api-comparison` | endpoint diagnóstico confirmó los tres hechos | Valentina + martes 12:00 | PASS |
| D. UI web | textbox y botón reales en 8001 → proxy → 9999 | `session_id=aester:main`, `user_id=local-user`, sin `conversation_id`; turns generados por backend | endpoint diagnóstico confirmó los tres hechos | Valentina + martes 12:00 visible | PASS para esta frase exacta |

Evidencia máquina A-C: `reports/memory/path_comparison_pre_fix.json` (`3/3`).

Evidencia UI:

- escritura turn `turn-1784233988911-k31i90`;
- lectura turn `turn-1784233998795-lw10q5`;
- namespace `temporary:aester:main`;
- item `proyecto-luna` con `name`, `primary_source` y `deadline`;
- respuesta visible: `Recuerdo que su fuente principal es Valentina, la fecha límite es el martes a las 12:00.`

## Por qué 60/60 y 20/20 convivieron con el fallo de UI

La suite dorada se volvió a ejecutar contra el backend real: `20/20` en `reports/cognitive/golden_phase2_recheck.json`. No usa mocks HTTP, pero tampoco reproduce la identidad ni el ciclo de sesión del navegador.

Hallazgos concretos en `scripts/cognitive_golden_suite.mjs`:

1. Cada request inyecta `session_id`, `user_id='cognitive-golden'` y `turn_id`; nunca prueba que la UI los genere o propague.
2. Usa frases fixture que coinciden exactamente con los regex del extractor: `su fuente principal es Camila`. La frase real de Fase 1, `tiene como fuente principal Camila`, pierde la fuente.
3. El assertion de escritura M5 valida route y el texto `durante esta conversación`, no inspecciona `attributes_saved` ni el registro recién leído.
4. La recuperación M7 sí valida Camila/plazo, pero únicamente después de guardar con la gramática conocida por el fixture.
5. `false_memory_confirmations` solo cuenta confirmaciones cuando `row.ok` ya es falso. Una escritura parcial queda `ok=true`, por lo que el detector no la considera falsa.
6. No prueba ausencia de `conversation_id`, fallback `local-user`, sesión estática `aester:main`, dos conversaciones del navegador ni reformulaciones semánticas fuera del corpus.

Los tests unitarios de `server/aester/tests/cognitive_repair.test.js` llaman el writer directamente con `sessionId` y `userId` fijos y usan `AESTER_MEMORY_DIR` temporal. Son válidos para la función, pero evitan por completo frontend, HTTP y resolución real de identidad/sesión.

## Conclusión

Las cuatro rutas son equivalentes cuando reciben la frase y los identificadores que los tests esperan. El fallo no es una separación de backend: es cobertura insuficiente de gramática, identidad y sesión. La Fase 1 ya demostró el contraejemplo real: misma UI y mismo backend, frase natural distinta, confirmación de éxito con `Camila` ausente.
