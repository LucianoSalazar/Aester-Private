# Migracion segura hacia Aester limpio

Fecha: 2026-06-16

## Nueva base principal

La nueva carpeta principal de Aester es:

`C:\Users\salaz\OneDrive\Desktop\Aester-Jarvis-UI-CLEAN-ORIGINAL`

La carpeta anterior queda solo como fuente historica de capacidades:

`C:\Users\salaz\OneDrive\Desktop\Aester-Jarvis-UI`

## Backups creados

Antes de modificar la carpeta limpia se crearon backups en:

`C:\Users\salaz\OneDrive\Desktop\Aester_MIGRATION_BACKUPS\20260616-002800`

Los backups excluyen carpetas generadas pesadas como `node_modules`, `.git`, `dist` y `.vite`.

## Archivos migrados

Backend y capacidades:

- `server/index.js`
- `server/aester/automations.js`
- `server/aester/core.js`
- `server/aester/memory.js`
- `server/aester/ollama.js`
- `server/aester/persona.js`
- `server/aester/router.js`
- `server/aester/tools.js`
- `server/routes/chat.js`
- `server/routes/memory.js`
- `server/routes/status.js`
- `server/routes/schedule.js`
- `server/routes/skills.js`
- `server/routes/automations.js`

Memoria:

- `data/aester/memory/action_history.json`
- `data/aester/memory/active_context.json`
- `data/aester/memory/app_preferences.json`
- `data/aester/memory/automation_history.json`
- `data/aester/memory/conversation_recent.json`
- `data/aester/memory/conversation_summaries.json`
- `data/aester/memory/decisions.json`
- `data/aester/memory/file_index.json`
- `data/aester/memory/knowledge_interests.json`
- `data/aester/memory/memory_index.json`
- `data/aester/memory/model_notes.json`
- `data/aester/memory/personality_notes.json`
- `data/aester/memory/preferences.json`
- `data/aester/memory/profile.json`
- `data/aester/memory/projects.json`
- `data/aester/memory/tool_usage.json`
- `data/aester/memory/ui_preferences.json`
- `data/aester/memory/voice_preferences.json`

Launcher y configuracion:

- `desktop_app/main.py`
- `start_aester.bat`
- `config.json`
- `.env`
- `.env.example`

Documentacion y organizacion:

- `docs/README_AESTER.md`
- `docs/MIGRATION_AUDIT_AESTER.md`
- `backend/README.md`
- `memory/README.md`
- `personality/README.md`
- `actions/README.md`
- `integrations/README.md`
- `config/README.md`
- `migration_review/README.md`

## Archivos no migrados directamente

No se reemplazaron archivos visuales de la interfaz limpia. En particular, no se aplicaron sobre la base limpia:

- `index.html`
- `style.css`
- `src/components/chat.js`
- `src/components/system-monitor.js`
- `src/config/agent.json`
- `src/config/theme.js`
- `src/core/scene.js`
- respaldos `.bak` de componentes visuales

Motivo: esos archivos podian traer layout roto, paneles mezclados, CSS desordenado o cambios que afectaran el orbe. Se copiaron a `migration_review/` solo para revision manual.

Nota: la carpeta limpia ya mostraba algunos archivos visuales modificados frente a su Git local. Esta migracion no copio encima los visuales desde `Aester-Jarvis-UI`.

## Capacidades disponibles

- Chat local de Aester sin depender de OpenClaw Gateway.
- Ollama local con modelo principal `qwen2.5:3b`.
- Fallbacks configurados: `qwen2.5:1.5b`, `phi3:mini`, `qwen2.5-coder:3b`, `aester-fast`.
- Modo `Aester Lite`.
- Memoria activa con recuperacion relevante, no memoria completa en cada prompt.
- Personalidad Aester migrada.
- Herramientas locales migradas.
- Automatizaciones locales migradas.
- Preparacion para n8n en la capa de automatizaciones.
- Panel de estado con modelo activo, Ollama, memoria y modo local.
- Launcher Python con PySide6 apuntando a la carpeta limpia.

## Configuracion de Ollama

Modelo principal:

`qwen2.5:3b`

Parametros actuales:

- `num_ctx`: 2048
- `num_predict`: 120
- `temperature`: 0.7
- `keep_alive`: 30m
- endpoint: `http://127.0.0.1:11434`

Para cambiar modelo, editar `.env`:

`AESTER_OLLAMA_MODEL=nombre-del-modelo`

Tambien se puede ajustar `config.json`, pero `.env` tiene prioridad en runtime.

## Verificacion realizada

- `npm install`: OK.
- `node --check` sobre backend: OK.
- `python -m py_compile desktop_app/main.py`: OK.
- `npm run dev`: OK, interfaz en `http://localhost:8001`, backend en `http://localhost:9999`.
- `npm run build`: OK.
- PySide6 / QtWebEngine import: OK.
- Launcher Python: abre y se mantiene vivo; se cerro despues de la prueba.
- UI/orbe: OK. Se detecto `three-container` y canvas principal visible de 635x698.
- Consola navegador: sin errores criticos.
- Chat simple: OK con `qwen2.5:3b` en 5.47 s.
- Pregunta de memoria: OK con respuesta local `aester-memory` en 0.26 s.
- Modelo inexistente: OK, no cae la app y usa fallback disponible.
- Ollama no disponible simulado por puerto invalido: OK, devuelve `ollama_offline` y mantiene fallback local por memoria.

Advertencias:

- `server/routes/schedule.js` registra `spawn openclaw ENOENT` porque la CLI `openclaw` no esta instalada o no esta en PATH. La app no se cae.
- `npm run build` muestra warnings normales por chunk grande y scripts GSAP no modulares del proyecto original.

## Como abrir Aester ahora

Opcion escritorio:

1. Abrir `C:\Users\salaz\OneDrive\Desktop\Aester-Jarvis-UI-CLEAN-ORIGINAL\start_aester.bat`

Opcion terminal:

```powershell
cd C:\Users\salaz\OneDrive\Desktop\Aester-Jarvis-UI-CLEAN-ORIGINAL
npm run dev
```

Luego abrir:

`http://localhost:8001`

Backend:

`http://localhost:9999`

Estado de Ollama/Aester:

`http://localhost:9999/api/model-status`

## Pendiente

- Revisar manualmente `migration_review/` antes de traer cualquier cambio visual.
- Decidir si se instala o elimina dependencia de `openclaw` para agenda/schedule.
- Conectar n8n real si se va a usar fuera del modo preparado.
- Afinar tiempos de Ollama si `qwen2.5:3b` vuelve a tardar en equipos cargados.
- Revisar cambios visuales ya presentes en la carpeta limpia frente a Git, sin mezclarlos con esta migracion.

## Carpetas antiguas que no se deben tocar por ahora

- `C:\Users\salaz\OneDrive\Desktop\Aester-Jarvis-UI`
- `C:\Users\salaz\OneDrive\Desktop\Aester_MIGRATION_BACKUPS`
- Cualquier carpeta historica tipo `Aester`, `Aester Modular` o `Aester Final 07` hasta una nueva auditoria especifica.
