# Aester Gmail OAuth Recovery

Fecha: 2026-07-03

## Estado actual

Gmail no esta caido por codigo de Aester ni por el bridge de n8n. La credencial OAuth conectada en n8n apunta a un cliente OAuth eliminado en Google Cloud.

Error real observado:

```text
The OAuth client was deleted.
```

## Comportamiento seguro actual

Mientras Gmail no tenga OAuth valido:

- Aester no envia correos.
- Aester no marca correos como enviados.
- Aester prepara el borrador local.
- Aester guarda accion pendiente para reintento.
- Telegram/backend siguen funcionando.

## Como recuperar Gmail

1. Abrir Google Cloud Console.
2. Crear o restaurar un OAuth Client para aplicacion web/escritorio compatible con n8n.
3. Configurar los redirect URI que n8n indique para OAuth.
4. Abrir n8n.
5. Editar o recrear la credencial `Gmail account`.
6. Reautenticar la cuenta Google.
7. Probar el workflow `Aester Google Workspace Cloud Bridge` con `gmail_create_draft`.
8. Confirmar que el resultado contiene `draftId`.

## Prueba segura

Usar una solicitud de borrador, no envio directo:

```powershell
Invoke-RestMethod `
  -Uri http://localhost:9999/api/google-workspace/handle `
  -Method Post `
  -ContentType application/json `
  -Body '{"rawText":"Aester, redacta un borrador de correo para prueba@correo.com sobre prueba segura de Gmail","chatId":5938605126,"source":"manual-test"}'
```

Resultado esperado tras reparar OAuth:

- `route = gmail`
- `cloudDraft.ok = true`
- `cloudDraft.draftId` presente
- El correo queda como borrador, no enviado.

## No hacer

- No extraer secretos desde la base de n8n.
- No pegar client secrets en documentacion.
- No enviar correos reales hasta confirmar el borrador.
- No activar workflows antiguos duplicados de Telegram.
