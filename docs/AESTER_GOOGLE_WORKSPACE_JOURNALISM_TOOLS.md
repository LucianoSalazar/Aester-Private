# Aester Google Workspace Journalism Tools

Fecha: 2026-07-02

## Estado

Google Workspace quedo preparado dentro del backend local y conectado al Main Orchestrator por rutas separadas. En esta maquina n8n tiene credenciales para Google Drive, Google Docs, Gmail y Google Calendar. El backend no imprime ni extrae tokens; las acciones cloud reales deben ejecutarse desde n8n con nodos oficiales Google.

## Herramientas

- Google Drive: Knowledge Center local, memoria documental, fuentes e indice.
- Google Docs: preparacion de documentos vivos por fases y estructura periodistica.
- Gmail: preparacion de borradores, sin envio automatico.
- Google Calendar: agenda local, eventos simples y planes semanales pendientes de sync.
- Journalism Workflow: estructura de noticia, reportaje, pauta, minuta, fuentes, preguntas y proximos pasos.

## Endpoints locales

- `GET /api/google-workspace/status`
- `POST /api/google-workspace/intent`
- `POST /api/google-workspace/handle`

El Main Orchestrator llama:

`POST http://localhost:9999/api/google-workspace/handle`

## Frases entendidas

Drive:

- `Aester, busca en Drive trasplantes`
- `encuentra mi informe`
- `busca mi presentacion`
- `archivo pdf en Drive`

Docs:

- `crea un Google Docs sobre trasplantes`
- `crea una noticia`
- `redacta un reportaje`
- `crea pauta`
- `crea minuta`

Gmail:

- `redacta un correo para Carolina`
- `prepara un correo`
- `crea un borrador`
- `responder correo`

Journalism:

- `busca fuentes y crea noticia`
- `busca en Drive y crea un Docs`
- `prepara una pauta y un correo`
- `convierte esto en noticia`

## Gmail

Regla absoluta: Aester no envia correos sin confirmacion explicita. Confirmaciones validas:

- `si, envialo`
- `envialo`
- `mandalo ahora`
- `confirma envio`
- `manda ese correo`
- `si, manda el correo`

Si falta destinatario, Aester pide el email exacto. No inventa correos para Carolina Valencia ni Carolina Ana Carreno.

Persistencia local de acciones pendientes:

`D:\Aester\Aester_Activo\data\aester\pending_actions\pending_google_actions.json`

Las acciones expiran en 30 minutos.

## Credenciales

Credenciales n8n detectadas:

- Telegram: presente.
- Google Drive: presente.
- Google Docs: presente.
- Gmail: presente.
- Google Calendar: presente.

Para conectar manualmente en n8n:

1. Crear credencial Google OAuth2 o credenciales separadas Drive/Docs/Gmail.
2. Asignar la credencial a nodos oficiales Google Drive, Google Docs y Gmail.
3. Mantener Drive en solo lectura.
4. Mantener Gmail en modo borrador y envio solo con confirmacion.
5. No copiar tokens en nodos Code ni documentos.

## Pruebas

Sin credenciales:

- `Aester, busca en Drive trasplantes` responde que Drive esta listo pero falta credencial.
- `Aester, crea un Google Docs para una noticia sobre trasplantes` responde que Docs esta preparado y muestra estructura.
- `Aester, redacta un correo para Carolina sobre documentacion pendiente` pide el email exacto.
- `si, envialo` no envia nada si no hay borrador pendiente valido.

Regresion:

- `hola` sigue a Chat normal.
- `busca noticias de Chile hoy` sigue a Web Search.
- `Aester, necesito ayuda con mis gastos` sigue a Finance.

## Rollback

Backups n8n creados en:

`D:\Aester\Aester_Activo\docs\n8n-backups`

Backups principales:

- `D:\Aester\Aester_Activo\docs\n8n-backups\database-before-google-workspace-20260702-230150.sqlite`
- `D:\Aester\Aester_Activo\docs\n8n-backups\Aester Main Orchestrator - BEFORE GOOGLE WORKSPACE - 20260702-230220.json`
- `D:\Aester\Aester_Activo\docs\n8n-backups\Aester Main Orchestrator - AFTER GOOGLE WORKSPACE FINAL - 20260702-232130.json`

Backups de archivos fuente en:

`D:\Aester\Aester_Activo\docs\file-backups`

Para rollback rapido de n8n, detener n8n y restaurar:

`C:\Users\salaz\.n8n\database.sqlite`

desde el backup `database-before-google-workspace-*.sqlite`.

## No tocado

No se tocaron UI Desktop, CSS, Vite, desktop app, Starter V2, Cloudflare, Telegram Trigger, voz, personalidad, modelos, memoria general, safeGenerate, credenciales ni tokens.
