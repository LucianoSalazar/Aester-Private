# Reporte Fase 1 - Estabilizacion

Fecha: 2026-07-15

## Resultado

Fase 1 completada. Se dejo un solo sistema de memoria activo en `data/aester/memory`, porque es el store que inicializa `server/index.js`, usa `server/aester/core.js`, alimenta los endpoints `/api/memory` y conserva la memoria conversacional real. La antigua `memory-base` solo alimentaba la capa cognitiva y partia de un seed separado.

La cognicion fue desacoplada de `memory-base`, migrada al store activo y validada antes y despues del archivado. No quedan imports runtime hacia la ruta retirada.

## Migracion y archivado

- Estado inicial: 60 hechos JSONL, todos historicos/inactivos; 145 eventos.
- Migrado: 11 recuerdos, 8 estados de proyectos y 9 estados de herramientas.
- Rechazado: 0 registros.
- Estado final: 88 hechos totales, 28 activos, 60 historicos preservados; 146 eventos.
- Backup interno: `data/aester/memory/_migration_backups/pre-memory-base-2026-07-15T21-58-02-815Z`.
- Archivado: `server/aester/_deprecated/memory-base-2026-07-15`.
- Verificacion: hashes SHA-256 identicos para los 7 archivos movidos.
- Idempotencia: una segunda ejecucion de la migracion agrega 0 registros.

## Pomodoro

No existia en el arbol activo ni en los respaldos revisados la clase Pomodoro descrita por el prompt. Solo habia una ruta futura en n8n. Para no modificar Presence ni el entrypoint, se creo `desktop_app/pomodoro.py` como modulo Qt reutilizable.

El constructor conecta explicitamente `self._timer.timeout.connect(self._tick)`. Las pruebas cubren conteo `3 -> 2 -> 1 -> 0`, finalizacion, pausa, reanudacion y reset. Resultado: 2/2 pruebas aprobadas.

## Estado de integraciones de voz y Google

- Kokoro: modelo `hexgrad/Kokoro-82M` descargado en cache local; 336.636.218 bytes. El entorno de entrenamiento puede importar `kokoro`, pero el runtime de voz todavia usa Edge TTS.
- ElevenLabs: deshabilitado y sin API key configurada.
- Google Drive: credencial directa del backend no configurada. La ruta n8n esta verificada por operaciones reales y el mapping de Drive esta listo; quedan seis elementos historicos pendientes de sincronizacion.

## Pruebas

| Prueba | Resultado |
|---|---|
| Cognicion unificada antes del archivado | OK |
| Cognicion unificada despues del archivado | OK |
| Memory engine en directorio temporal | OK |
| Memory commands en directorio temporal | OK |
| Continuidad conversacional en directorio temporal | OK |
| Pomodoro Qt | 2/2 OK |
| Frontend `http://127.0.0.1:8001/` | HTTP 200 |
| Backend `http://127.0.0.1:9999/api/status` | HTTP 200 |
| Consulta al cerebro rapido | OK, modelo `aester-ultra-fast-local`, proveedor local |
| Escritura/lectura memoria unificada | OK, aislada y sin contaminar memoria real |

## Hallazgos

- `npm test` sigue definido para fallar deliberadamente y no representa la suite real; las pruebas se ejecutaron por archivo.
- Los 60 hechos preexistentes estaban inactivos por un historial de 60 altas y 60 olvidos. Se preservaron sin reactivarlos automaticamente.
- La raiz Git ya tenia 309 cambios ajenos/preexistentes al comenzar. Esta fase solo registra sus propios archivos y no adopta esos cambios.

## Puertos y rollback

- Frontend confirmado en 8001; no se introdujo ninguna referencia frontend/avatar a 9999.
- Backend confirmado en 9999.
- `C:\Users\salaz\OneDrive\Desktop\Aester-Jarvis-UI-CLEAN-ORIGINAL` no fue modificado.
- Rollback: restaurar `D:\Aester\Backups\pre-fase-1-2026-07-15_173727` o revertir los archivos de esta rama y restaurar el backup interno de memoria.

