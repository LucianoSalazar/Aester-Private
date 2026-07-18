# Cambios — Fase 2: Memoria avanzada

Fecha: 2026-07-15  
Rama: `fase-2-memoria`  
Backup previo: `D:\Aester\Backups\pre-fase-2-2026-07-15_180154`

## Implementación

- Se instaló ChromaDB 1.0.15 en `.venv-memory`, aislado del Python del sistema.
- Se creó la colección persistente `aester_episodic` en `data/aester/memory/chroma/`.
- Se migraron 32 entradas episódicas desde el JSONL unificado. JSONL sigue siendo la fuente canónica; Chroma es un índice reconstruible.
- Se agregó consulta vectorial local con embeddings deterministas `aester-multilingual-hash-v1` (384 dimensiones, normalización multilingüe básica, coseno). No descarga modelos ni usa APIs pagas.
- La búsqueda episódica quedó disponible mediante `GET /api/memory/search?...&semantic=true`. Se dejó opt-in porque el arranque frío medido de Chroma es costoso; la búsqueda normal conserva su latencia anterior.
- Se agregaron a las memorias nuevas `valid_from`, `valid_until`, `semantic_key`, `last_confirmed_at` y `review_status`.
- Se migraron 88 registros existentes a esos campos, con backup interno y segunda pasada idempotente (`changed=0`).
- Se creó `executive_memory.sqlite` con las tablas `working_memory`, `task_state` y `task_steps`.
- Se escribió y leyó una tarea real de aceptación (`phase2-acceptance-test`) y se la completó correctamente.
- Se agregó un auditor manual que lista contradicciones sin resolverlas y marca como `review` datos sin confirmación tras X meses (`--months=`, default 6).

## Archivos principales

- `server/aester/memory/chroma_bridge.py`
- `server/aester/memory/episodic_memory.js`
- `server/aester/memory/executive_store.js`
- `server/aester/memory/memory_store.js`
- `server/aester/memory/memory_retriever.js`
- `server/routes/memory.js`
- `scripts/migrate_semantic_validity.mjs`
- `scripts/audit_semantic_memory.mjs`
- `tests/test_episodic_memory.py`
- `tests/test_executive_memory.mjs`
- `tests/test_semantic_memory.mjs`
- `requirements-memory.txt`

## Seguridad y reversibilidad

- Backup completo verificado: 57.281 archivos, 3.179.665.222 bytes, 0 errores.
- Backup previo a vigencia semántica: `data/aester/memory/_migration_backups/pre-semantic-validity-2026-07-15T22-11-56-013Z/facts.jsonl`.
- No se modificó memoria emocional/contextual.
- No se tocó frontend/avatar ni se introdujeron referencias nuevas al puerto 9999 allí.
- Chroma puede borrarse y regenerarse desde `facts.jsonl`; SQLite usa WAL y claves/constraints explícitas.
