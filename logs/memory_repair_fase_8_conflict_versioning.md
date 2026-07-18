# Reparación de memoria — Fase 8: actualización y conflictos

Fecha: 2026-07-16
Rama: `memoria-repair-fase-8-conflict-versioning`
Backup previo: `D:\Aester\Backups\memory-repair-fase-8-2026-07-16_180820`

## Resultado

Las actualizaciones de atributos ya no mezclan valores vigentes ni eliminan silenciosamente el anterior. Tanto la memoria temporal como la persistente mantienen:

- `attributes`: única versión vigente;
- `attribute_history`: versiones anteriores con `status=superseded`, `valid_from`, `valid_until` y `replaced_by`.

El historial también forma parte de la verificación read-after-write. La respuesta natural consulta solo `attributes`, por lo que nunca presenta simultáneamente la fuente antigua y la nueva.

## Evidencia

- `server/aester/tests/memory_conflict_versioning.test.js`: OK.
  - Temporal: Teresa → Mónica; solo Mónica vigente, Teresa queda invalidada con fecha de fin.
  - Persistente: Ricardo → Isabel; solo Isabel vigente, Ricardo queda invalidado con fecha de fin.
  - Ambos updates tienen transacción verificada y las lecturas no verbalizan el valor anterior.
- UI real:
  1. `Informe Cobalto` se guardó con Valeria y viernes 13:00.
  2. Se actualizó a Jimena y martes 08:00.
  3. La lectura posterior respondió únicamente Jimena y martes 08:00.
- Suite focalizada de conflictos, ciclo de scopes, semántica, read-after-write, aislamiento y cognición: OK.
- Suite dorada: `reports/cognitive/golden_phase8_conflicts.json`, 20/20.

No se modificaron Presence, voz, modelos, n8n ni puertos.
