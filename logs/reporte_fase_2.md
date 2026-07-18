# Reporte de validación — Fase 2

Fecha: 2026-07-15

## Resultado

Fase 2 aprobada. ChromaDB funciona embebido, la memoria episódica es consultable por similitud vectorial, las memorias semánticas tienen vigencia temporal y la memoria ejecutiva puede escribir/leer tareas y pasos.

## Esquema final

### ChromaDB

- Colección: `aester_episodic`
- Distancia: coseno (`hnsw:space=cosine`)
- Embedding: `aester-multilingual-hash-v1`, 384 dimensiones
- Documento: contenido del episodio
- Metadata: `type`, `active`, `source`, `created_at`, `updated_at`, `valid_from`, `valid_until` cuando existe, `semantic_key`, `importance`, `confidence`
- Registros migrados: 32; recuento tras segunda migración: 32 (upsert idempotente)

### SQLite

- `working_memory(id PK, task_id, current_focus, context_json, status, created_at, updated_at)`
- `task_state(id PK, objective, remaining_json, decisions_json, status, error, created_at, updated_at)`
- `task_steps(task_id, step_index, attempt, tool_name, input_json, output_json, status, error, started_at, completed_at, PK compuesta, FK task_state)`
- Estados de tarea permitidos: `active`, `paused`, `completed`, `failed`.
- Estados de paso permitidos: `pending`, `running`, `completed`, `failed`, `blocked`.

## Migraciones y auditoría real

- Vigencia: 88/88 registros actualizados; segunda ejecución: 0 cambios.
- Entradas semánticas activas auditadas: 27.
- Contradicciones detectadas: 0.
- Datos con más de 6 meses sin confirmar marcados para revisión: 0.
- El detector fue probado además con un fixture contradictorio: detectó 1 contradicción y no la resolvió.

## Mediciones

- Datos de memoria antes: 150.929 bytes.
- Datos de memoria después: 17.387.452 bytes.
- Incremento de datos: 17.236.523 bytes (~16,44 MiB), dominado por Chroma (17.140.068 bytes, 5 archivos).
- SQLite ejecutivo: 36.864 bytes.
- Entorno Python aislado: 362.524.325 bytes, 12.901 archivos (dependencias instaladas, no runtime persistente ni versionado).
- Backend Node antes de activar la ruta: 68.943.872 bytes RSS.
- Backend Node después del reinicio/consulta: 79.953.920 bytes RSS (medición puntual; Chroma corre en proceso hijo efímero).
- Pico RSS del proceso Chroma durante migración: 113.119.232 bytes.
- Consulta semántica fría directa: 17.202 ms; consulta fría por API tras caché de SO: 4.889 ms.
- Decisión: consulta semántica explícita con `semantic=true`; no se agrega esa latencia al chat normal.

## Pruebas ejecutadas

- `node tests/test_executive_memory.mjs` — OK; escritura/lectura, tres tablas y paso completado.
- `.venv-memory/Scripts/python.exe tests/test_episodic_memory.py` — OK; 3 episodios migrados, upsert idempotente, sin recuperar inactivos y match semántico esperado.
- `node tests/test_semantic_memory.mjs` — OK; migración, contradicción y marcado por antigüedad.
- `node server/aester/tests/memory_engine.test.js` — OK en memoria temporal.
- `node server/aester/tests/memory_commands.test.js` — OK en memoria temporal.
- `node server/aester/cognition/run-cognition-tests.js` — OK en memoria temporal.
- API real `GET /api/memory/search?semantic=true` — OK, 1 episodio activo devuelto.
- Frontend `http://127.0.0.1:8001` — HTTP 200.
- Backend `http://127.0.0.1:9999/api/memory/status` — OK; 88 totales, 28 activos, 60 inactivos, 146 eventos.

## Observaciones

- `node:sqlite` emite en Node 24 una advertencia de API experimental, pero las pruebas funcionales y de persistencia pasan.
- El embedding local evita descargas externas y mantiene privacidad/reproducibilidad. La similitud se basa en vectores de tokens, conceptos y n-gramas; puede reemplazarse en el futuro por un encoder local más potente sin cambiar el esquema.
- El árbol de trabajo contiene cambios ajenos preexistentes; esta fase sólo prepara para commit los archivos enumerados en el changelog.
