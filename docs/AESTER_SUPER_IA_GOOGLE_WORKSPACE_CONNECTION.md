# Aester Super IA Google Workspace Connection

Fecha: 2026-07-03

## Objetivo

Convertir Google Workspace en capa productiva de Aester sin tocar UI, voz, modelos, frontend, desktop ni credenciales en texto plano.

## Backups

- SQLite n8n:
  `D:\Aester\Aester_Activo\docs\n8n-backups\database-before-super-ia-google-workspace-20260703-133934.sqlite`
- Export `Aester Main Orchestrator`:
  `D:\Aester\Aester_Activo\docs\n8n-backups\Aester Main Orchestrator - BEFORE SUPER IA GOOGLE WORKSPACE - 20260703-133934.json`
- Export `Aester Web Search`:
  `D:\Aester\Aester_Activo\docs\n8n-backups\Aester Web Search - BEFORE SUPER IA GOOGLE WORKSPACE - 20260703-133934.json`
- File backups:
  `D:\Aester\Aester_Activo\docs\file-backups\super-ia-google-workspace-20260703-134220`

`PRAGMA integrity_check` de n8n: `ok`.

## Credenciales auditadas

Existen credenciales n8n para:

- Telegram;
- Google Drive;
- Google Docs;
- Gmail;
- Google Calendar.

No se imprimieron secretos ni tokens.

## Archivos modificados

- `server\aester\knowledge\drive-knowledge-center.js`
- `server\aester\google-workspace\google-tools.js`
- `server\routes\google-workspace.js`
- `server\aester\brain\router.js`
- base activa n8n: workflow `Aester Main Orchestrator`

## Workflow n8n actualizado

`Aester Main Orchestrator` mantiene:

- Chat normal;
- Web Search placeholder existente;
- Finance;
- Google Drive local bridge;
- Google Docs local bridge;
- Gmail local bridge;
- Journalism local bridge.

Se agrego:

- `GOOGLE CALENDAR - Local Bridge`
- `Google Tool Branch Switch` con 5 salidas.
- Router con frases de Knowledge Center y Calendar.

## Endpoints

- `GET /api/google-workspace/status`
- `POST /api/google-workspace/intent`
- `POST /api/google-workspace/handle`

## Pruebas realizadas

Pasaron:

- `node --check server\aester\knowledge\drive-knowledge-center.js`
- `node --check server\aester\google-workspace\google-tools.js`
- `node --check server\routes\google-workspace.js`
- `node --check server\aester\brain\router.js`
- `GET /api/status`
- `GET /api/google-workspace/status`
- guardar memoria documental;
- buscar en Knowledge Center;
- crear documento vivo por fases;
- consultar calendario local;
- crear evento local pendiente de sync;
- proponer plan semanal sin crear eventos masivos;
- preparar borrador Gmail sin enviar;
- Finance: registrar gasto;
- Chat normal: `hola`.

## Resultados de prueba

- Memoria: guardada en `01_Memory`.
- Indice: actualizado en JSON y Markdown.
- Docs live: creado en `05_Generated_Docs`.
- Calendar: evento local preparado para sync Google.
- Gmail: borrador seguro preparado, sin envio automatico.
- Finance: sigue funcionando.
- Supabase: sigue opcional.

## Limitacion consciente

El backend no extrae credenciales OAuth cifradas de n8n. Por seguridad, la ejecucion cloud real de Drive/Docs/Calendar/Gmail debe correr dentro de n8n con sus nodos oficiales y credenciales existentes. La capa implementada deja Aester estable, enrutable, documentado y con metadata local lista para sincronizar.

## Actualizacion 2026-07-03 - Cierre Orchestrator + Google

Se reparo el runtime real de n8n:

- Cloudflare publico activo: `https://losses-luther-runtime-intense.trycloudflare.com`
- `WEBHOOK_URL` aplicado: `https://losses-luther-runtime-intense.trycloudflare.com/`
- `NODE_OPTIONS=--use-system-ca`

Workflows activos confirmados:

- `Aester Main Orchestrator`
- `Aester Google Workspace Cloud Bridge`
- `Aester Web Search`

Workflow antiguo:

- `Aester telegram` no aparece activo en la base real auditada.

Correccion adicional:

- `Aester Web Search` enviaba a Tavily el objeto `$json.query` de n8n en vez del texto del usuario. Se corrigio la version activa para usar `body.query/body.rawText`.

Pruebas reales:

- Drive: upload real OK.
- Docs: Google Doc real OK.
- Calendar: listado y evento real OK.
- Web Search: 5 resultados reales OK.
- Finance: resumen local OK.
- Gmail: fallback seguro OK, pero draft cloud pendiente por OAuth eliminado.

## Rollback

1. Detener n8n y backend si estan activos.
2. Restaurar SQLite desde `docs\n8n-backups\database-before-super-ia-google-workspace-20260703-133934.sqlite`.
3. Restaurar archivos desde `docs\file-backups\super-ia-google-workspace-20260703-134220`.

## No tocado

No se tocaron UI Desktop, avatar, CSS, Vite, dist, `desktop_app/main.py`, `start_aester.ps1`, Starter V2, Cloudflare, voz, emojis, personalidad, modelos, memoria general, safeGenerate, tokens, credenciales en texto plano ni assets visuales.
