# Reparación de memoria — Fase 9: evaluación acotada de Mem0

Fecha de inspección: 2026-07-16
Rama: `memoria-repair-fase-9-mem0-evaluation`
Backup previo: `D:\Aester\Backups\memory-repair-fase-9-2026-07-16_181209`

## Decisión

No integrar Mem0 en esta reparación.

Mem0 es una referencia arquitectónica válida, pero no aporta hoy una capacidad imprescindible que justifique sumar otra capa de almacenamiento, extracción y recuperación después de que Aester ya validó namespaces, read-after-write, búsqueda reformulada, ciclo temporal/persistente y versionado de conflictos. Integrarlo ahora duplicaría responsabilidades y ampliaría la superficie de regresión de una corrección ya comprobada.

## Inspección focalizada

- Repositorio: `mem0ai/mem0` — https://github.com/mem0ai/mem0
- Licencia: Apache-2.0, compatible con una evaluación o integración futura.
- Release inspeccionado: `mem0ai 2.0.12`, publicado el 2026-07-13.
- Commit de procedencia fijable: `42cf18c4e6adb448e981aa1c7b55c1602b0cb670` (`v2.0.12`).
- Artefacto Python: wheel `mem0ai-2.0.12-py3-none-any.whl`, SHA-256 `6b7e1afa466f6e14dd34b5e9222c159a69fad38f8d787e73adbf91dbb29e73e2`.
- API útil: filtros por `user_id`, `agent_id` y `run_id`; búsqueda semántica/híbrida; historial de memoria; CRUD.
- OSS JavaScript disponible mediante `mem0ai/oss`; servidor REST self-hosted disponible como sidecar.

Fuentes oficiales consultadas:

- Release y procedencia: https://pypi.org/project/mem0ai/
- Repositorio y defaults: https://github.com/mem0ai/mem0
- Búsqueda y filtros: https://docs.mem0.ai/core-concepts/memory-operations/search
- Servidor OSS REST: https://docs.mem0.ai/open-source/features/rest-api

## Riesgos concretos para Aester

1. La configuración por defecto de Mem0 usa un LLM y embeddings de OpenAI; mantener Aester local-first exigiría configurar y probar proveedores locales adicionales, fuera del alcance y contrario a la prohibición de agregar conexiones/modelos sin evidencia.
2. El servidor OSS agrega FastAPI/Docker, autenticación, otro proceso y otro puerto; la librería embebida agrega un subsistema de almacenamiento y extracción paralelo al núcleo Node actual.
3. La documentación oficial muestra evolución reciente del contrato de filtros y migraciones entre variantes OSS/Platform. Aester tendría que fijar versión y mantener un adaptador propio de todos modos.
4. Una adopción parcial no reemplaza el contrato crítico propio de Aester: propagación HTTP/UI, identidad canónica, confirmación read-after-write y mensajes honestos.
5. Duplicar Mem0 y JSONL durante una transición crearía precisamente el riesgo de copias divergentes que esta reparación eliminó.

## Condición para reevaluar

Solo convendría un prototipo aislado si aparece una necesidad real de recuperación semántica a gran escala o multi-hop que supere las pruebas actuales. Debe usar versión y commit fijados, vector store local, LLM/embedding local, dataset sintético, puerto aislado y un adaptador desmontable sin acceso a la memoria productiva.

Rollback de ese eventual prototipo: eliminar el adaptador y su dependencia/servicio, borrar únicamente su directorio sintético aislado y conservar el motor JSONL actual como fuente de verdad.

## Verificación de no integración

- No se instaló paquete ni CLI.
- No se creó servicio, contenedor, puerto, API key o conexión.
- No se modificaron `package.json` ni `package-lock.json`; hashes observados:
  - `package.json`: `610A487B884D9413FD6603E1CC3F7A0A18C83E9062DF82F350C5921FB766A4C9`
  - `package-lock.json`: `AC0A15324931BE8629DDE8056A1D7558E06EBB730CEC0E3B2A68646F26580D97`
