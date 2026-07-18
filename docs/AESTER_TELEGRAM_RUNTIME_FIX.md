# Aester Telegram Runtime Fix

Fecha: 2026-07-03

## Alcance

Reparacion quirurgica de la cadena:

Telegram -> Cloudflare -> n8n -> Aester Main Orchestrator -> Send Final Telegram Message

No se tocaron UI, CSS, Vite, desktop, orbe/avatar, voz, modelos, Finance, Google Cloud Bridge, Drive/Docs/Calendar, Gmail OAuth, Supabase, memoria base, credenciales ni tokens.

## Backup

- SQLite n8n:
  `D:\Aester\Aester_Activo\docs\n8n-backups\database-before-telegram-websearch-fix-20260703-212051.sqlite`
- Export workflows:
  - `Aester Main Orchestrator - BEFORE TELEGRAM WEBSEARCH FIX - 20260703-212051.json`
  - `Aester Web Search - BEFORE TELEGRAM WEBSEARCH FIX - 20260703-212051.json`
- Manifiesto:
  `D:\Aester\Aester_Activo\docs\file-backups\web-search-fix-20260703-212051.txt`

`PRAGMA integrity_check`: `ok`.

## Diagnostico

Telegram si llegaba a n8n.

Ejecuciones reales del workflow `Aester Main Orchestrator`:

- Mensaje: `Hola`
- Telegram Trigger: OK
- Prepare Telegram Input: OK
- Aester Intent Router: `CHAT_NORMAL`
- HTTP Request a Aester: OK
- Normalize Final Telegram Response: OK
- Send Final Telegram Message: fallo con `ETIMEDOUT`

Otra ejecucion:

- Mensaje: `Busca una noticia de Chile hoy`
- Router: `WEB_SEARCH`
- Aester Web Search: devolvio resultados reales
- Normalize Final Telegram Response: caia a fallback porque no leia `input.results`
- Send Final Telegram Message: fallo con `ETIMEDOUT`

## Causa exacta

Hubo dos causas en la cadena Telegram:

1. El envio final por Telegram fallaba por timeout de red desde Node/n8n hacia `api.telegram.org`.
   La prueba de red mostro DNS con IPv6 e IPv4, y Node solo conecto correctamente cuando se uso:
   `--use-system-ca --dns-result-order=ipv4first`

2. El normalizador final no leia `results` cuando Web Search devolvia un payload Tavily.
   Por eso podia responder fallback aunque la busqueda web hubiese traido datos.

## Reparacion aplicada

Runtime n8n reiniciado con:

```powershell
WEBHOOK_URL=https://losses-luther-runtime-intense.trycloudflare.com/
NODE_OPTIONS=--use-system-ca --dns-result-order=ipv4first
```

Se actualizo:

- `D:\Aester\Aester_Activo\scripts\Iniciar_Aester_Total_ControlCenter.ps1`

para que futuros reinicios apliquen:

```powershell
NODE_OPTIONS=--use-system-ca --dns-result-order=ipv4first
```

En la base activa real de n8n:

- `C:\Users\salaz\.n8n\database.sqlite`

se actualizo `Aester Main Orchestrator`:

- `Normalize Final Telegram Response` ahora lee `input.results` y genera texto con fuentes.
- `Send Final Telegram Message` ahora tiene retry:
  - `retryOnFail=true`
  - `maxTries=3`
  - `waitBetweenTries=5000`

La misma correccion se aplico al `activeVersionId` del workflow para que n8n ejecute el snapshot correcto.

## Estado final

Workflows activos:

- `Aester Main Orchestrator`
- `Aester Google Workspace Cloud Bridge`
- `Aester Web Search`

Workflow antiguo:

- `Aester telegram` no aparece activo en la base auditada.

Cloudflare:

- `runtime/cloudflare_url.txt`: `https://losses-luther-runtime-intense.trycloudflare.com`
- `WEBHOOK_URL` usado: `https://losses-luther-runtime-intense.trycloudflare.com/`

## Como probar

Desde Telegram:

```text
hola
```

Esperado:

- nueva ejecucion en `Aester Main Orchestrator`;
- `Send Final Telegram Message` sin `ETIMEDOUT`;
- respuesta visible en Telegram.

Prueba Web Search desde Telegram:

```text
busca noticias de Chile hoy
```

Esperado:

- ruta `WEB_SEARCH`;
- texto con fuentes reales;
- no fallback generico.

## Si Cloudflare cambia

Reiniciar usando el Control Center para regenerar URL publica y registrar webhook:

```powershell
D:\Aester\Aester_Activo\Iniciar_Aester_Total.bat
```

Verificar en log de n8n que aparezcan:

- `Activated workflow "Aester Main Orchestrator"`
- `Activated workflow "Aester Web Search"`
- `Activated workflow "Aester Google Workspace Cloud Bridge"`

## Nota honesta

Codex no puede enviar mensajes desde la cuenta Telegram personal de Luciano. La reparacion deja n8n listo y corrige el fallo observado en ejecuciones reales. La confirmacion final requiere enviar un mensaje nuevo desde Telegram y verificar que ya no aparece `ETIMEDOUT`.
