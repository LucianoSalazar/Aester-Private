# Aester Web Search Fix

Fecha: 2026-07-03

## Alcance

Reparacion quirurgica de Web Search en la cadena real de Aester. No se tocaron UI, CSS, Vite, desktop, orbe/avatar, voz, modelos, Google Cloud Bridge, Drive/Docs/Calendar, Gmail, Supabase, credenciales ni tokens.

## Backup

- SQLite n8n:
  `D:\Aester\Aester_Activo\docs\n8n-backups\database-before-telegram-websearch-fix-20260703-212051.sqlite`
- Export workflows:
  - `Aester Main Orchestrator - BEFORE TELEGRAM WEBSEARCH FIX - 20260703-212051.json`
  - `Aester Web Search - BEFORE TELEGRAM WEBSEARCH FIX - 20260703-212051.json`
- Manifiesto:
  `D:\Aester\Aester_Activo\docs\file-backups\web-search-fix-20260703-212051.txt`

## Causa exacta

Habia tres puntos separados:

1. `Aester Web Search` ya habia sido corregido para enviar texto real a Tavily, pero el `activeVersionId` debia mantenerse alineado para ejecutar el snapshot correcto.

2. En `Aester Main Orchestrator`, el normalizador final no leia `input.results`.
   Cuando Tavily devolvia:

```json
{
  "query": "...",
  "results": []
}
```

el normalizador buscaba `telegramText`, `texto`, `text`, `answer`, etc., pero no `results`, y podia caer en fallback.

3. En la app local, Web Search se ejecutaba, pero despues podia dejar que el modelo local redactara una respuesta demasiado corta. Para evitar respuestas ambiguas, las busquedas web exitosas ahora devuelven lista de fuentes de forma deterministica.

## Payload correcto

Desde Main Orchestrator hacia Web Search:

```json
{
  "query": "busca noticias de Chile hoy",
  "rawText": "busca noticias de Chile hoy",
  "chatId": 5938605126,
  "source": "telegram",
  "user": "Luciano"
}
```

Desde backend hacia n8n:

```json
{
  "busqueda": "busca noticias de Chile hoy",
  "query": "busca noticias de Chile hoy",
  "source": "aester",
  "user": "Luciano"
}
```

No se envia objeto completo como `query`.
No se envia `undefined`.
No se envia `null`.

## Cambios aplicados

Workflow `Aester Main Orchestrator`:

- `Normalize Final Telegram Response` ahora lee `input.results`.
- Si hay resultados, responde con:
  - titulo;
  - resumen/contenido;
  - link;
  - busqueda usada.

Backend:

- `D:\Aester\Aester_Activo\server\aester\tools\n8n_web_search.js`
  - se agrego respuesta deterministica `buildWebSearchResultsReply`;
  - fallback vacio ahora dice que la busqueda fue intentada y no trajo resultados utiles.
- `D:\Aester\Aester_Activo\server\aester\core.js`
  - Web Search exitoso devuelve fuentes reales directamente;
  - la capa cognitiva no puede interceptar Finance/Google/Web Search antes de herramientas.

## Pruebas realizadas

App/backend:

- `busca noticias de Chile hoy`
  - ruta: `web_search`
  - modelo: `aester-web-search-results`
  - devuelve fuentes reales.
- `busca en internet informacion sobre trasplantes en Chile`
  - ruta: `web_search`
  - devuelve fuentes reales.
- `verifica noticias recientes sobre Pfizer`
  - ruta: `web_search`
  - devuelve fuentes reales.
- `Aester, busca en Drive trasplantes`
  - ruta: `google_workspace`
  - no usa Web Search.
- `hola`
  - ruta: `ultra_fast_local`.
- `Aester, cuanto he gastado hoy`
  - ruta: `finance_personal`.

n8n:

- `Aester Web Search`: activo.
- Webhook `http://localhost:5678/webhook/aester`: devuelve 5 resultados.
- `Aester Main Orchestrator`: activo.
- `Aester Google Workspace Cloud Bridge`: activo.

Checks:

- `node --check server\aester\tools\n8n_web_search.js`: OK
- `node --check server\aester\core.js`: OK
- `http://localhost:5678/healthz`: OK
- `http://localhost:8001`: OK
- `http://localhost:9999/api/status`: OK
- `http://localhost:9999/api/tools/web-search/status`: OK
- `http://localhost:9999/api/finance/status`: OK

## Rollback

Restaurar la base n8n desde:

```text
D:\Aester\Aester_Activo\docs\n8n-backups\database-before-telegram-websearch-fix-20260703-212051.sqlite
```

Y revertir manualmente los cambios en:

- `server\aester\tools\n8n_web_search.js`
- `server\aester\core.js`
- `scripts\Iniciar_Aester_Total_ControlCenter.ps1`

## Estado final

Si el usuario pide buscar en internet, Aester busca en internet de verdad y devuelve fuentes reales o un error tecnico claro. Ya no debe responder que no encontro datos suficientes sin haber intentado Web Search.
