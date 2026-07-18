# Reparación de memoria — Fase 7: ciclo temporal y persistente

Fecha: 2026-07-16
Rama: `memoria-repair-fase-7-scope-lifecycle`
Backup previo: `D:\Aester\Backups\memory-repair-fase-7-2026-07-16_180437`

## Resultado

La lectura estructurada informa ahora `scopes_found`, lo que permite demostrar si el recuerdo recuperado proviene de conversación, persistencia o ambos. La memoria temporal continúa exclusivamente en el mapa particionado del proceso y nunca entra al JSONL; la persistente continúa exclusivamente en el namespace persistente del usuario.

## Evidencia de ciclo de vida

Prueba real `scripts/phase7_restart_scope_probe.mjs`:

1. Se guardó temporalmente `Cuaderno Fugaz` y persistentemente `Registro Permanente`.
2. Antes del reinicio, la API de sesión contenía solo el temporal y el listado de disco solo el persistente.
3. Se reinició realmente el backend: PID 16224 → 32508.
4. Tras reiniciar, `Cuaderno Fugaz` respondió «No tengo recuerdos guardados»; `Registro Permanente` recuperó Bruno y miércoles 16:00.
5. Se olvidó `Registro Permanente` con verificación transversal.
6. Se reinició nuevamente: PID 32508 → 9116.
7. Tras el segundo reinicio, `Registro Permanente` siguió ausente y el listado de disco reportó cero coincidencias.

Prueba UI real adicional: el historial visual todavía mostraba el antiguo guardado de `Bitácora Neblina`, pero después del reinicio una consulta nueva respondió que no había recuerdo guardado. Esto confirma que el frontend no convierte su historial visual en memoria recuperable.

## Regresión

- `server/aester/tests/memory_scope_lifecycle.test.js`: OK; separación física/lógica, `scopes_found` y limpieza temporal sin afectar persistencia.
- Suite focalizada de scopes, semántica, read-after-write, namespaces y cognición: OK.
- Suite dorada: `reports/cognitive/golden_phase7_scope_lifecycle.json`, 20/20.

No se borró memoria real; el único dato persistente eliminado fue el fixture del namespace de prueba. No se modificaron Presence, voz, modelos, n8n ni puertos.
