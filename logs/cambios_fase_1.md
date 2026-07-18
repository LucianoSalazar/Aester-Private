# Cambios Fase 1 - Estabilizacion

Fecha: 2026-07-15
Rama: `fase-1-estabilizacion`
Backup: `D:\Aester\Backups\pre-fase-1-2026-07-15_173727`

- `server/aester/memory.js`: permite redirigir la memoria con `AESTER_MEMORY_DIR` para pruebas aisladas.
- `server/aester/memory/memory_store.js`: conserva metadata de capa, proyecto, estado y procedencia en el store JSONL unificado.
- `server/aester/memory/memory_writer.js`: centraliza la politica de guardado y bloquea secretos, tokens y credenciales.
- `server/aester/cognition/context-retriever.js`: deja de leer `memory-base` y consulta exclusivamente el store unificado.
- `server/aester/cognition/cognitive-adapter.js`: usa la politica de memoria activa.
- `server/aester/cognition/run-cognition-tests.js`: prueba la cognicion contra memoria temporal unificada.
- `scripts/migrate_memory_base_to_unified.mjs`: migracion idempotente, con dry-run, backup interno y rechazo de valores secretos.
- `scripts/smoke_phase1.mjs`: smoke tests de frontend, backend, cerebro rapido y memoria aislada.
- `desktop_app/pomodoro.py`: implementacion Qt desacoplada; `QTimer.timeout` queda conectado a `_tick`.
- `tests/test_pomodoro.py`: pruebas de conteo, finalizacion, pausa, reanudacion y reset.
- `data/aester/memory/facts.jsonl`: 28 registros preservados desde `memory-base`.
- `data/aester/memory/events.jsonl`: evento auditable de migracion.
- `data/aester/memory/_migration_backups/`: copia previa de los archivos de datos antes de migrar.
- `server/aester/_deprecated/memory-base-2026-07-15/`: archivo byte-identico del sistema retirado; no se borro.
- `logs/fase1_backend_runtime.out.log` y `logs/fase1_backend_runtime.err.log`: salida del backend reiniciado para validar runtime.

No se tocaron Presence, modelos de audio, workflows n8n, comunicacion backend-Ollama, `desktop_app/main.py`, configuracion del puerto backend ni `CLEAN-ORIGINAL`.

