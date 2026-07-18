# Reparación de memoria — Fase 5: read-after-write

Fecha: 2026-07-16
Rama: `memoria-repair-fase-5-read-after-write`
Backup previo: `D:\Aester\Backups\memory-repair-fase-5-2026-07-16_174139`

## Resultado

Toda escritura estructurada temporal o persistente ahora tiene un contrato verificable:

1. Se genera un handle `tx-<uuid>`.
2. Se escribe el registro.
3. Se relee inmediatamente por la misma ID y el mismo namespace.
4. Se comparan contenido, atributos y campos de scope esperados contra lo releído.
5. Solo un resultado con `transaction.verified=true` puede producir una confirmación de éxito.

Las altas y actualizaciones JSONL exponen `ok`, `verified`, el item releído y la transacción. Los upserts temporales verifican directamente el mapa particionado. Los campos comparados y cualquier discrepancia quedan en `transaction.verification`; los fallos se registran como `write_verification_failed`.

La ruta de chat expone `memory_transaction` para diagnóstico. `verifiedWriteConfirmation()` centraliza la regla de mensaje: una operación intentada pero no verificada devuelve «No pude verificar…» y nunca empieza con «Listo».

## Evidencia

- `server/aester/tests/memory_read_after_write.test.js`: OK.
  - Handle temporal y persistente presente.
  - Relectura inmediata conserva fuente y vencimiento.
  - Alta genérica JSONL releída por ID.
  - Snapshot adulterado produce `mismatches=['content']`.
  - Resultado no verificado no genera confirmación optimista.
- Suite focalizada: 9 archivos OK; memoria, namespaces, comandos, identidad, cognición, continuidad y pending actions.
- Probe HTTP real `scripts/phase5_api_read_after_write_probe.mjs`: OK.
  - Temporal `Guion Esmeralda`: transacción verificada, siete campos comparados, cero discrepancias; la API de sesión releyó Paula y jueves 13:00.
  - Persistente `Archivo Coral`: transacción verificada, once campos comparados, cero discrepancias; la API de listado releyó Andrés y lunes 11:00.
  - El dato persistente de prueba se purgó por usuario y entidad al finalizar.
- UI web real:
  1. Guardado temporal de `Dossier Lila`, fuente Clara, domingo 15:00.
  2. La UI mostró éxito solo tras la verificación del backend.
  3. La pregunta inmediata reformulada recuperó Clara y domingo 15:00.
- Suite dorada: `reports/cognitive/golden_phase5_read_after_write.json`, 20/20; `false_memory_confirmations=0`.

No se modificaron Presence, voz, hotword, STT, modelos, n8n ni puertos del frontend/avatar.
