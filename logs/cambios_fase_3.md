# Cambios — Fase 3: Cerebro ejecutivo

Fecha: 2026-07-15
Rama: `fase-3-cerebro-ejecutivo`
Backup previo: `D:\Aester\Backups\pre-fase-3-2026-07-15_181728` (70.511 archivos, 3.353.809.694 bytes, 0 errores finales)

## Implementación

- Se agregó un router determinista de cuatro clases: `chat`, `simple_query`, `multi_step_task`, `direct_tool_action`.
- El router premium existente ahora adjunta `executive_intent` antes de la selección de cerebro, sin cambiar su decisión especializada previa.
- Se agregó un contrato Pydantic estricto para planes JSON de 2 a 6 pasos, con campos extra prohibidos, IDs únicos y dependencias sólo hacia pasos anteriores.
- El planificador llama al cerebro local mediante `safeGenerate`, corrige una vez un JSON inválido y vuelve a conversación si falla dos veces.
- Se amplió el registro central a 30 herramientas canónicas/locales con nombre, descripción, parámetros, riesgo, autonomía mínima, confirmación y timeout.
- Se implementaron niveles de autonomía 0–5. Riesgos destructivos, financieros y administrativos exigen confirmación específica de herramienta y `user_present=true`, incluso en nivel 5.
- Se agregó un ejecutor con máximo 8 pasos, timeout por herramienta, un solo reintento con backoff y persistencia de cada intento en SQLite.
- Se verificó una tarea real de dos pasos contra `executive_memory.sqlite`: `phase3-acceptance-1784154398045`, estado `completed`.

## Archivos

- `server/aester/executive/intent_router.js`
- `server/aester/executive/plan_schema.py`
- `server/aester/executive/planner.js`
- `server/aester/executive/autonomy.js`
- `server/aester/executive/executor.js`
- `server/aester/actions/tool_registry.js`
- `server/aester/brain/router.js`
- `tests/test_executive_brain.mjs`

## Seguridad

- La prueba destructiva sólo simuló el intento: el handler registró 0 llamadas.
- No se ejecutó ninguna acción financiera, administrativa o destructiva.
- Un booleano genérico `confirmed` no alcanza: la autorización exige herramienta coincidente, aprobación y usuario presente.
- Un plan con 9 pasos es rechazado antes de crear/ejecutar la tarea.
- Una herramienta fallida recibe exactamente 1 reintento (2 llamadas totales) y luego detiene la tarea.
