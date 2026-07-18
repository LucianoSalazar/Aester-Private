# Cambios — Fase 6: Conectores n8n prioritarios

Fecha: 2026-07-15
Rama: `fase-6-conectores-n8n`
Backup previo: `D:\Aester\Backups\pre-fase-6-2026-07-15_192500` (70.801 archivos, 3.604.422.104 bytes, 0 errores)

## Estrategia de aislamiento

- n8n estaba saludable en `127.0.0.1:5678`, con tres workflows activos.
- El árbol ya tenía cambios n8n concurrentes y dos backups marcados como eliminados.
- No se editó, importó ni reinició ningún workflow real.
- Los tres workflows nuevos se guardaron inactivos en `integrations/n8n_phase6/`.
- n8n 2.21.7 los importó 3/3 contra un perfil temporal, todos `active=0`; el perfil se eliminó y la instancia real permaneció HTTP 200 con sus tres workflows originales.

## Conectores

- Google Tasks: nodo n8n preparado; comandos `list/add` funcionales sobre espejo local. Cloud pendiente de una credencial `googleTasksOAuth2Api` nueva.
- RSS: filtro local por palabras clave y workflow cron → RSS → filtro → Telegram.
- Entrevistas: herramienta local faster-whisper invocable desde texto/voz y CLI.
- Archivo de fichas: estado seguro `pending_user_choice`; no se eligió Notion ni Obsidian por el usuario.
- Páginas web: comparación local sin persistir HTML y workflow con hash persistente + Telegram.

## Registro ejecutivo

Se agregaron seis herramientas a `server/aester/actions/tool_registry.js`: cuatro de lectura, una de escritura y una de estado/lectura. Ninguna es nivel 5. El registro total pasó de 30 a 36 herramientas y conservó el bloqueo obligatorio de acciones destructivas.

## Límites preservados

- No se usó ninguna API paga.
- No se enviaron mensajes Telegram durante las pruebas.
- No se agregó el scope de Google Tasks sin autorización OAuth.
- No se modificaron los workflows existentes ni la base n8n real.
- No se tocó frontend/avatar ni `CLEAN-ORIGINAL`.
