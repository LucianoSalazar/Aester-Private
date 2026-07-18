# Aester Bug Audit Before Multi-Brain

Fecha: 2026-06-23  
Carpeta oficial auditada: `C:\Users\salaz\OneDrive\Desktop\Aester-Jarvis-UI-CLEAN-ORIGINAL`

Esta fase fue solo auditoria, estabilizacion y limpieza previa. No se implemento Multi-Brain Engine.

## Checkpoint

Antes de modificar archivos se creo:

```text
C:\Users\salaz\OneDrive\Desktop\Aester-checkpoints\Aester-Bug-Audit-Before-Multibrain-Checkpoint-20260623-174658.zip
```

El checkpoint excluye `node_modules`, `dist` y logs vivos para evitar peso innecesario y archivos bloqueados.

## Bugs encontrados

1. `server/routes/schedule.js` intentaba ejecutar `openclaw cron list` aunque `openclaw` no existe en esta instalacion. Eso generaba ruido real en logs: `spawn openclaw ENOENT`.
2. `server/routes/skills.js` tenia badges/emoji con mojibake visible potencial en la UI.
3. `src/config/config-loader.js` podia volver a `JARVIS` y caracteres corruptos si `/api/config` fallaba.
4. `server/routes/chat.js` guardaba uploads locales en `.openclaw/media/inbound`, fuera de la estructura actual de Aester.
5. `src/components/chat.js` todavia mostraba errores tecnicos en ingles: `ERROR`, `Unknown error`, `CONNECTION ERROR`.
6. `src/components/chat.js` tenia texto chino visible para drag/drop y pegado de imagenes.
7. `src/components/schedule.js` tenia texto visible en chino/mojibake y usaba timezone `Asia/Taipei`.
8. `server/routes/voice.js` tenia mensajes de error en chino/mojibake y dependia del gateway legacy para responder.
9. `server/index.js` seguia mostrando logs de arranque como `JARVIS`.
10. `server/aester/memory.js` podia regenerar defaults con referencia a interfaz Jarvis y modelo viejo `aester-fast`.
11. `server/aester/ollama.js` no interpretaba bien una URL completa en `AESTER_OLLAMA_HOST`.
12. `src/components/draggable.js` emitia warning de consola `[JARVIS]`.
13. Habia logs antiguos en la raiz y carpetas de backup/migration dentro del proyecto.

## Bugs corregidos

- Schedule legacy:
  - Si `openclaw` no existe, se marca como no disponible y no se vuelve a intentar en bucle.
  - `/api/schedule` sigue respondiendo con jobs locales/automatizaciones.
  - El toggle de jobs legacy responde 503 claro si el CLI no existe.

- Skills:
  - Se reemplazaron badges corruptos por badges ASCII.
  - La lectura de skills legacy OpenClaw queda desactivada por defecto.
  - Se puede reactivar solo con `AESTER_INCLUDE_OPENCLAW_SKILLS=true`.

- Frontend config:
  - Fallback ahora siempre devuelve identidad Aester limpia.

- Chat:
  - Mensajes de error visibles ahora son breves y en espanol.
  - Drag/drop de archivos usa `Analiza estos archivos.`
  - Pegado de imagenes usa texto espanol.

- Agenda UI:
  - Textos visibles pasaron a espanol.
  - Timezone paso a `America/Santiago`.
  - Se escapan comillas en texto renderizado.

- Voz legacy backend:
  - `/api/voice` muestra errores en espanol.
  - Si el gateway legacy no esta activo, usa `handleAesterChat` local.
  - Si `whisper-cli` no esta disponible, informa que se puede seguir usando texto.

- Uploads:
  - Archivos adjuntos locales pasan a `data/aester/media/inbound`.

- Ollama:
  - `AESTER_OLLAMA_HOST` ahora acepta hostname simple o URL completa.
  - Se mantiene Safe Mode, Ultra Fast Mode y Local Only Fallback.

- Logs e identidad:
  - Logs de servidor ahora dicen `[AESTER]`.
  - Warning de draggable ahora dice `[AESTER]`.
  - Metadata de `package.json` queda coherente con Aester.

## Archivos basura encontrados

- Logs antiguos en raiz:
  - `aester-3-premium-dev.*.log`
  - `aester-capabilities-dev.*.log`
  - `aester-dev.*.log`
  - `aester-mic-fix-dev.*.log`
  - `aester-performance-dev.*.log`
  - `aester-urgent-fix-dev.*.log`

- Backups/migration antiguos dentro del proyecto:
  - `_backup_antes_final_patch_20260616_005551`
  - `_backup_antes_final_plus_20260616_010534`
  - `_backup_antes_merge_patch_20260616_011138`
  - `migration_review`

## Archivos eliminados o limpiados

Eliminado de forma segura tras verificar que cada ruta estaba dentro del workspace:

- 12 logs antiguos de raiz.
- 3 carpetas `_backup_...`.
- 1 carpeta `migration_review`.

Actualizado `.gitignore` para evitar que vuelvan:

```text
*.log
data/aester/logs/
_backup_*/
migration_review/
```

## Riesgos detectados

- Quedan comentarios internos en chino en varios archivos heredados. No son visibles en la UI y no se limpiaron en masa para evitar una refactorizacion grande sin beneficio funcional inmediato.
- `src/components/voice.js` es modulo legacy de VAD y no esta importado por `src/main.js`; se dejo por compatibilidad/documentacion tecnica.
- `server/gateway.js` conserva compatibilidad legacy OpenClaw/Jarvis. No esta activo si `GATEWAY_ENABLED` no esta en `true`.
- `package-lock.json` ya estaba modificado antes de esta auditoria; no se tocaron dependencias.
- El build mantiene warnings conocidos de Vite por scripts GSAP no modulares y chunk grande. No son errores de runtime.

## Pendiente

- Limpieza cosmetica futura de comentarios heredados en chino si se decide hacer una pasada de mantenimiento de codigo.
- Revisar si el modulo `src/components/voice.js` debe eliminarse o integrarse en una fase dedicada; no se elimino por seguridad.
- Antes de Multi-Brain, crear `docs/AESTER_MULTI_BRAIN_PLAN.md` y medir modelos instalados como pide la fase siguiente.

## Pruebas realizadas

- `npm run build`: correcto.
- `node --check`:
  - `server/index.js`
  - `server/routes/chat.js`
  - `server/routes/schedule.js`
  - `server/routes/skills.js`
  - `server/routes/voice.js`
  - `server/aester/memory.js`
  - `server/aester/ollama.js`
  - `src/components/chat.js`
  - `src/components/draggable.js`
  - `src/components/schedule.js`
  - `src/config/config-loader.js`
  - `src/main.js`
- `python .\desktop_app\main.py --check`: correcto.
- `http://localhost:8001/`: HTTP 200.
- `http://localhost:9999/api/status`: HTTP 200.
- `http://localhost:9999/api/model-status`: HTTP 200 y rapido.
- `http://localhost:9999/api/schedule`: HTTP 200.
- `http://localhost:9999/api/skills`: HTTP 200.
- Ollama `http://127.0.0.1:11434/api/tags`: respondia al inicio de la auditoria.
- `hola`: local rapido, 19 ms.
- `estas ahi`: local rapido, 14 ms.
- `que puedes hacer`: local rapido, 8 ms.
- Simulacion Ollama offline con URL completa:
  - parser de host: `127.0.0.1:11435`.
  - primer fallo offline: 115 ms.
  - segundo intento: `ollama_local_only` en 7 ms.
- Browser audit:
  - `body`, `html` y app con opacidad `1`, filtro `none`, pointer `auto`.
  - input editable.
  - click de microfono no deja pantalla gris.
  - sin overlay de voz pegado.
  - estado vuelve a `Listo`.
  - canvas/orbe visibles.
  - nucleo ocultable funciona y se restaura.
  - no aparece texto chino visible.
  - no aparece el timeout antiguo con caracteres no legibles.
  - consola del navegador sin errores/warnings.

## Estado final antes de Multi-Brain

Aester queda estable para continuar a la fase Multi-Brain:

- Frontend y backend activos.
- Ultra Fast Mode activo.
- Ollama Safe Mode activo.
- Local Only Fallback activo.
- `qwen2.5:1.5b` como modelo normal.
- Respuestas simples no usan Ollama.
- La interfaz no fue redisenada.
- El orbe no fue modificado visualmente.
- El microfono no bloquea la pantalla.
- El nucleo ocultable sigue funcionando.
- Se limpio basura segura del proyecto.
