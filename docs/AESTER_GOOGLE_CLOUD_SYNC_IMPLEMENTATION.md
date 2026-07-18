# Aester Google Cloud Sync Implementation

Fecha: 2026-07-03

## Alcance

Se activo una capa real de sincronizacion Google Cloud para Aester usando n8n y nodos oficiales de Google. No se tocaron UI, CSS, Vite, desktop_app, voz, modelos, tokens ni credenciales en texto plano.

## Workflow n8n activo

Workflow creado/actualizado en la base activa de n8n:

- `Aester Google Workspace Cloud Bridge`
- Webhook local: `http://localhost:5678/webhook/aester-google-workspace-cloud-bridge`
- Credenciales usadas desde n8n, sin imprimir secretos:
  - Google Drive
  - Google Docs
  - Google Calendar
  - Gmail

Operaciones soportadas por el bridge:

- `drive_search_folder`
- `drive_create_folder`
- `drive_upload_text`
- `drive_update_text`
- `docs_create_live`
- `calendar_list`
- `calendar_create`
- `gmail_create_draft`
- `gmail_send_message`

## Drive Knowledge Center real

Se creo/verifico en Google Drive la carpeta:

- `Aester Knowledge Center`

Se crearon las 12 subcarpetas oficiales:

- `00_Inbox`
- `01_Memory`
- `02_Knowledge`
- `03_Sources`
- `04_Journalism`
- `05_Generated_Docs`
- `06_Downloads`
- `07_Finance`
- `08_Calendar`
- `09_Gmail_Drafts_Metadata`
- `10_Backups`
- `99_Logs`

El mapeo real de IDs cloud quedo guardado en:

- `D:\Aester\Aester_Activo\data\aester\google_workspace\drive_cloud_mapping.json`

## Backend Aester

Archivos actualizados:

- `D:\Aester\Aester_Activo\server\aester\google-workspace\google-cloud-sync.js`
- `D:\Aester\Aester_Activo\server\aester\google-workspace\google-tools.js`

El backend ahora:

- llama al bridge n8n para Drive/Docs/Calendar/Gmail;
- mantiene espejo local del Knowledge Center;
- guarda fallback pendiente en `pending_cloud_sync.json` si n8n o Google fallan;
- devuelve links reales de Google Docs cuando la creacion cloud funciona;
- registra Gmail como pendiente si n8n responde sin `draftId`.

## Estado de pruebas

Pruebas OK:

- n8n arranca con `NODE_OPTIONS=--use-system-ca`.
- `Aester Google Workspace Cloud Bridge` queda activo.
- Webhook responde JSON real.
- Google Drive crea carpeta raiz y subcarpetas.
- Google Drive sube notas Markdown reales.
- Google Drive sube indices del Knowledge Center.
- Google Docs crea documento real y devuelve link real.
- Google Calendar lista eventos.
- Google Calendar crea evento real de prueba.
- Backend `/api/status` responde.
- Backend `/api/google-workspace/status` responde.
- `node --check` OK en archivos JS modificados.

Estado parcial:

- Gmail no pudo crear borrador real porque la credencial OAuth de Gmail en n8n responde: `The OAuth client was deleted.`
- No se tocaron credenciales ni tokens. El backend deja la accion en pendiente local/cloud para reintentar cuando se repare la credencial.

## Pendientes

- Reparar o recrear la credencial OAuth Gmail en n8n.
- Reprocesar items antiguos de `pending_cloud_sync.json` si se desea cerrar pendientes previos a esta activacion.

## Actualizacion 2026-07-03 - Reparacion Orchestrator

Estado actualizado:

- `Aester Main Orchestrator`: activo.
- `Aester Google Workspace Cloud Bridge`: activo.
- `Aester Web Search`: activo.
- `Aester telegram`: no aparece como workflow activo en la base auditada.

La causa del fallo de activacion del Main Orchestrator era runtime: n8n no estaba iniciado con una `WEBHOOK_URL` publica vigente. Se reinicio con Cloudflare activo y:

- `WEBHOOK_URL=https://losses-luther-runtime-intense.trycloudflare.com/`
- `NODE_OPTIONS=--use-system-ca`

Tambien se corrigio `Aester Web Search` en la base activa de n8n: la query enviada a Tavily ahora prioriza `body.query/body.rawText`, evitando enviar el objeto de query params de n8n.

Pruebas finales OK:

- Web Search devuelve 5 resultados reales.
- Drive sube archivo real.
- Docs crea documento real.
- Calendar lista y crea eventos reales.
- Finance responde resumen local.
- Gmail queda en fallback seguro por OAuth eliminado, sin envio automatico.

## Backups

Antes de modificar n8n y archivos se crearon backups en:

- `D:\Aester\Aester_Activo\docs\n8n-backups`
- `D:\Aester\Aester_Activo\docs\file-backups\google-cloud-sync-20260703-140503`

## Comandos utiles

Probar estado backend:

```powershell
Invoke-RestMethod http://localhost:9999/api/google-workspace/status
```

Probar bridge n8n:

```powershell
Invoke-RestMethod `
  -Uri http://localhost:5678/webhook/aester-google-workspace-cloud-bridge `
  -Method Post `
  -ContentType application/json `
  -Body '{"operation":"drive_search_folder","name":"Aester Knowledge Center"}'
```

Reiniciar n8n con certificados del sistema:

```powershell
$env:NODE_OPTIONS='--use-system-ca'
node C:\Users\salaz\AppData\Roaming\npm\node_modules\n8n\bin\n8n start
```
