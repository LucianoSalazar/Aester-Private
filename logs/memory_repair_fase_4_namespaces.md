# Reparación de memoria — Fase 4: sesiones y namespaces

Fecha: 2026-07-16
Rama: `memoria-repair-fase-4-session-scope`
Backup previo: `D:\Aester\Backups\memory-repair-fase-4-2026-07-16_171119`

## Resultado

Se unificó la propagación de `user_id`, `session_id` y `conversation_id` desde la ruta HTTP hasta el núcleo cognitivo, el escritor, el recuperador y la UI. El contexto queda fijado por conversación y se conserva entre turnos.

Namespaces efectivos:

- Temporal: `temporary:<user_id>:<session_id>:<conversation_id>`.
- Persistente: `persistent:<user_id>`, almacenado y consultado con `session_id=persistent` y `conversation_id=persistent`. El sentinel permite sobrevivir cambios de sesión sin omitir nunca los filtros de usuario, sesión y conversación.

La memoria temporal reside en una partición en proceso distinta de la persistente. Todas las operaciones estructuradas de lectura, búsqueda, actualización, desactivación, purga y deduplicación verifican el scope exacto. Los campos de scope son inmutables durante una actualización para impedir mover un registro a otro namespace conociendo su ID.

La UI genera una sola ID por carga/conversación, la reutiliza en cada turno, envía los tres identificadores y publica el contexto para que el panel de memoria consulte el mismo namespace. La respuesta HTTP devuelve el contexto efectivo para diagnóstico.

## Evidencia

- Chequeo sintáctico: 11 módulos modificados, sin errores.
- `server/aester/tests/memory_namespace_isolation.test.js`: OK. Cubre distinto usuario, distinta sesión, distinta conversación, persistencia entre sesiones del mismo usuario, búsqueda/listado aislados y purga temporal selectiva.
- Suite de regresión focalizada: 8 archivos OK; incluye motor y comandos de memoria, identidad, cognición unificada, continuidad y pending actions.
- Suite dorada: `reports/cognitive/golden_phase4_namespaces.json`, 20/20.
- Probe HTTP real: `scripts/phase4_api_namespace_probe.mjs`, OK.
  - Sesión A: `Bitácora Roble`, namespace A.
  - Sesión B: `Mapa Índigo`, namespace B.
  - A no listó B y B no listó A.
- UI web real en `http://127.0.0.1:8001/`:
  1. «Recuerda durante esta conversación que mi proyecto se llama Crónica Sauce, su fuente principal es Beatriz y vence el sábado a las 16:00.»
  2. Respuesta: «Listo, guardé Crónica Sauce durante esta conversación.»
  3. «¿Qué recuerdas de Crónica Sauce?»
  4. Respuesta: «Recuerdo que tu proyecto se llama Crónica Sauce, su fuente principal es Beatriz, la fecha límite es el sabado a las 16:00.»
- Trazas de los dos turnos UI: escritura y lectura estructuradas, 10 ms y 14 ms, sin errores; la lectura reportó un recuerdo.
- Runtime durante la validación: un listener en 8001 y uno en 9999. Presence reinició el backend una vez después de una consulta conversacional que excedió el timeout; el listener recuperado volvió con el mismo código y los probes deterministas pasaron.

## Decisiones y límites

- Los datos históricos sin scope explícito no se incorporan automáticamente a prompts ni búsquedas estructuradas. Se preservan en disco, pero quedan fuera de lectura hasta una migración segura y atribuible.
- Las pruebas fallidas creadas durante el diagnóstico fueron eliminadas por su namespace exacto; no se borró memoria real.
- No se modificaron Presence, hotword, STT, modelos, n8n ni puertos del frontend/avatar.
