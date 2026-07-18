# Aester Telegram Bridge

Fecha de actualizacion: 2026-07-01

Carpeta activa: `D:\Aester\Aester_Activo`

## Estado final del workflow

Workflow real auditado:

`Aester telegram`

Workflow ID:

`4wxLwecVDMOkANCz`

Estado en base de n8n:

`active = 1`

Estructura final:

```text
Telegram Trigger
  -> HTTP Request
  -> Normalize Aester Telegram Response
  -> Send a text message
```

## Backups

Ubicacion:

`D:\Aester\Aester_Activo\docs\n8n-backups\`

Backups creados antes de modificar:

- `database-before-telegram-master-antierror-fix-20260701-210244.sqlite`
- `Aester telegram - BEFORE MASTER ANTIERROR FIX - 20260701-210244.json`

Export final posterior:

- `Aester telegram - AFTER MASTER ANTIERROR FIX FINAL - 20260701-210521.json`

Backups creados durante la correccion sobre la version activa real:

- `database-before-active-execution-normalize-fix-20260701-213449.sqlite`
- `Aester telegram - ACTIVE VERSION AFTER NORMALIZE FIX - 20260702-013931.json`

## Correccion aplicada en la version activa real

Hallazgo principal:

n8n estaba ejecutando la version activa guardada en `workflow_history`, no solo el borrador en `workflow_entity.nodes`.

Version activa auditada:

```text
workflowId = 4wxLwecVDMOkANCz
activeVersionId = 08589e4e-a7f5-4ba7-8caa-86fb216092cd
```

La ejecucion real `41` mostro:

```json
{
  "HTTP Request": {
    "text": "Entendido."
  },
  "Normalize Aester Telegram Response": {
    "chatId": 5938605126,
    "telegramText": "Mi rey, recibí tu mensaje, pero no pude leer bien la respuesta de Aester."
  }
}
```

Root cause:

El nodo Normalize activo no leia `input.text`, por eso usaba fallback aunque Aester respondia correctamente.

Correccion aplicada:

- `workflow_entity.nodes`
- `workflow_history.nodes` de `activeVersionId = 08589e4e-a7f5-4ba7-8caa-86fb216092cd`

Verificacion local contra el codigo activo en `workflow_history`:

```json
{
  "input": {
    "text": "Entendido."
  },
  "output": {
    "chatId": 5938605126,
    "telegramText": "Entendido."
  }
}
```

Si n8n ya estaba corriendo antes de esta correccion, reiniciar n8n o desactivar/reactivar el workflow puede ser necesario para que el proceso cargue la version activa corregida desde la base.

Reinicio verificado:

```text
n8n healthz = ok
Activated workflow "Aester telegram" (ID: 4wxLwecVDMOkANCz)
Editor = https://verbal-snapshot-hero-format.trycloudflare.com
```

Durante el reinicio aparecio un error TLS de Node al activar Telegram:

```text
unable to verify the first certificate
```

Se relanzo n8n con:

```powershell
$env:WEBHOOK_URL="https://verbal-snapshot-hero-format.trycloudflare.com/"
$env:NODE_OPTIONS="--use-system-ca"
$env:N8N_DIAGNOSTICS_ENABLED="false"
npx n8n
```

Con esa configuracion el workflow `Aester telegram` activo correctamente.

## Nodo Telegram Trigger

Recibe mensajes desde Telegram mediante n8n.

No se tocaron credenciales ni token del bot.

## Nodo HTTP Request

Nombre:

`HTTP Request`

Configuracion auditada:

```text
Method: POST
URL: http://localhost:9999/api/chat
Authentication: None
Body: JSON
```

Body:

```json
{
  "message": "{{ $json.message.text }}",
  "source": "telegram",
  "user": "Luciano"
}
```

Nota tecnica:

La prueba real contra Aester local mostro que `/api/chat` actualmente devuelve `text` en la raiz. El usuario habia observado ejecuciones con `texto`. Para evitar fallback falso, Normalize soporta ambos campos: `texto` y `text`.

## Nodo Normalize

Nombre exacto:

`Normalize Aester Telegram Response`

Tipo:

`Code`

Codigo final:

```js
const input = $input.first()?.json || {};

let aesterText =
  input.texto ??
  input.text ??
  input.body?.texto ??
  input.body?.text ??
  input.data?.texto ??
  input.data?.text ??
  input.response?.texto ??
  input.response?.text ??
  input.result?.texto ??
  input.result?.text ??
  input.reply ??
  input.response ??
  input.answer ??
  input.message ??
  "";

if (typeof aesterText !== "string") {
  try {
    aesterText = JSON.stringify(aesterText);
  } catch (error) {
    aesterText = "";
  }
}

aesterText = aesterText.trim();

if (!aesterText) {
  aesterText = "Mi rey, recibí tu mensaje, pero no pude leer bien la respuesta de Aester.";
}

return [
  {
    json: {
      chatId: 5938605126,
      telegramText: aesterText
    }
  }
];
```

Salida esperada:

```json
{
  "chatId": 5938605126,
  "telegramText": "respuesta real de Aester"
}
```

Regla importante:

Si el HTTP Request trae `texto` o `text`, esta salida debe usar esa respuesta real. El fallback solo se usa si no existe texto en ninguna ruta soportada.

## Nodo Telegram final

Nombre real:

`Send a text message`

Configuracion final auditada:

```text
Chat ID: ={{ $json.chatId }}
Text: ={{ $json.telegramText }}
Append Attribution: false
```

No usa texto fijo. No lee directo del HTTP Request. Solo lee la salida del Normalize.

## Como iniciar Cloudflare

Abrir PowerShell:

```powershell
cloudflared tunnel --url http://localhost:5678
```

Copiar la URL activa que se vea en terminal, por ejemplo:

```text
https://NOMBRE-ACTIVO.trycloudflare.com
```

No usar URL vieja si Cloudflare fue reiniciado.

## Como iniciar n8n con WEBHOOK_URL

En otra terminal PowerShell:

```powershell
$env:WEBHOOK_URL="https://URL-ACTIVA.trycloudflare.com/"
npx n8n
```

La URL debe terminar con `/`.

No iniciar n8n para Telegram sin `WEBHOOK_URL`, porque Telegram necesita una URL publica vigente.

## Como probar desde Telegram

Con Aester local en `http://localhost:9999`, n8n en `http://localhost:5678` y Cloudflare activo:

1. Enviar desde Telegram:

```text
Aester, me escuchas desde Telegram?
```

2. Revisar en n8n ejecuciones:

```text
Telegram Trigger: verde
HTTP Request: verde
Normalize Aester Telegram Response: verde
Send a text message: verde
```

3. Validar HTTP Request:

Debe tener `texto` o `text` con respuesta real de Aester.

4. Validar Normalize:

Debe tener:

```text
chatId = 5938605126
telegramText = misma respuesta real de Aester
```

5. Validar Telegram:

Debe enviar `telegramText`.

## Errores comunes

### Telegram responde fallback aunque Aester respondio

Revisar salida del HTTP Request.

Si aparece:

```text
text = respuesta real
```

o:

```text
texto = respuesta real
```

Normalize debe convertirlo a `telegramText`. Si no lo hace, el nodo Normalize esta desactualizado.

### Telegram responde `undefined`

El nodo Telegram final esta leyendo una ruta equivocada. Debe usar:

```text
={{ $json.telegramText }}
```

### Telegram responde `=`

La expresion del nodo Telegram esta mal escrita. Debe ser exactamente:

```text
={{ $json.telegramText }}
```

### Telegram responde JSON crudo

Normalize esta tomando un objeto completo en vez del texto real. Revisar el orden de rutas en el Code Node.

### Aparece atribucion automatica de n8n

Revisar `Append Attribution`, debe ser `false`.

### Aester esta apagado

Encender backend local:

```powershell
node --env-file=.env server/index.js
```

Luego verificar:

```text
http://localhost:9999/api/status
```

### n8n no recibe Telegram

Revisar:

- Cloudflare esta corriendo.
- `WEBHOOK_URL` usa la URL activa.
- Workflow `Aester telegram` esta activo.
- No hay otra instancia de n8n corriendo con URL vieja.

## Prueba local realizada

Se verifico Aester local:

```text
POST http://localhost:9999/api/chat
```

Payload:

```json
{
  "message": "Aester, prueba Telegram bridge",
  "source": "telegram",
  "user": "Luciano"
}
```

Resultado:

`/api/chat` respondio correctamente con campo raiz `text`.

Tambien se valido la funcion Normalize con entradas:

- `texto`
- `text`
- `body.texto`
- `body.text`
- `data.texto`
- `data.text`
- `response.texto`
- `response.text`
- `result.texto`
- `result.text`
- `reply`
- `answer`
- `message`

## Nota de prueba real Telegram

La ultima ejecucion real auditada fue la `41`. Esa ejecucion ocurrio antes de corregir `workflow_history.activeVersionId` y confirmo el fallo: HTTP Request traia `text = "Entendido."`, pero Normalize enviaba fallback.

Despues de la correccion se simulo la entrada real del HTTP Request contra el codigo activo del nodo Normalize y la salida fue `telegramText = "Entendido."`.

Para cerrar la prueba real end-to-end, enviar un nuevo mensaje por Telegram con n8n reiniciado o el workflow reactivado. La nueva ejecucion debe mostrar:

```text
HTTP Request.text = respuesta real de Aester
Normalize.telegramText = misma respuesta real de Aester
Send a text message.text = misma respuesta real de Aester
```

Nota:

El webhook de Telegram registrado es:

```text
POST 4b119758-1302-4734-a40d-c8e93bf88f30/webhook
```

Una llamada manual local a esa ruta respondio `403 Forbidden` y no genero ejecucion nueva. Eso evita simular falsamente una ejecucion Telegram real desde fuera del Telegram Trigger.

## Proxima mejora

Cambiar `chatId` fijo temporal:

```text
5938605126
```

por chatId dinamico desde Telegram Trigger:

```js
$json.message.chat.id
```

Solo hacerlo despues de cerrar la integracion fija y confirmar ejecuciones verdes.
