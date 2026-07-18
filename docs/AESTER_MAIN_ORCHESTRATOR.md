# Aester Main Orchestrator

Fecha: 2026-07-02

Workflow creado:

`Aester Main Orchestrator`

Workflow ID:

`AesterMainOrchestrator_344674767d`

Estado actual:

`inactive`

Se dejo inactivo a proposito para no pelear el webhook del bot de Telegram con el workflow activo `Aester telegram`. El workflow original sigue activo y funciona como respaldo.

## Backups

Carpeta:

`D:\Aester\Aester_Activo\docs\n8n-backups\`

Backups obligatorios creados:

- `Aester telegram - BEFORE MAIN ORCHESTRATOR.json`
- `database-before-main-orchestrator.sqlite`

Backups adicionales utiles:

- `Aester Web Search - BEFORE MAIN ORCHESTRATOR.json`
- `Aester Main Orchestrator - IMPORT.json`
- `Aester Main Orchestrator - CREATED.json`

## Estructura General

El flujo esta organizado como un cerebro unico:

```text
Telegram Trigger
  -> Prepare Telegram Input
  -> Aester Intent Router
  -> Visual Branch Switch
      -> CHAT NORMAL - HTTP Request to Aester
      -> WEB SEARCH - Placeholder Response
      -> DRIVE - Placeholder Response
      -> APPS / APPSHEET FUTURE - Placeholder Response
  -> Normalize Final Telegram Response
  -> Send Final Telegram Message
```

Tambien se agregaron sticky notes por seccion para que el canvas sea legible:

1. Entrada Telegram
2. Preparar mensaje
3. Router / cerebro de decision
4. Rama chat normal
5. Rama web search
6. Rama Google Drive
7. Rama futuras apps
8. Normalizar y responder

## Prepare Telegram Input

Normaliza la entrada de Telegram a:

```json
{
  "chatId": 5938605126,
  "rawText": "...mensaje original...",
  "textLower": "...mensaje en minusculas...",
  "source": "telegram",
  "user": "Luciano"
}
```

Ademas conserva `message.text` para que la rama de chat normal pueda mantener el body historico del HTTP Request.

## Router

Nodo:

`Aester Intent Router`

El router genera:

```json
{
  "route": "CHAT_NORMAL | WEB_SEARCH | DRIVE | APPS_FUTURE",
  "routeIndex": 0
}
```

Reglas actuales:

- `DRIVE`: drive, documento, documentos, archivo, archivos, pdf, google drive, busca en drive, encuentra mi documento, abre mi documento.
- `WEB_SEARCH`: busca en internet, buscar en internet, noticias, hoy, actual, ultima, ultimas, verifica, investiga, fuente, fuentes, que paso.
- `APPS_FUTURE`: pomodoro, estudiar, temporizador, foco, concentracion, finanzas, plata, gasto, gastos.
- `CHAT_NORMAL`: todo lo demas.

El router normaliza acentos antes de comparar, asi una palabra con tilde y su version sin tilde entran igual.

## Rama Chat Normal

Mantiene la ruta segura:

```text
Prepare Telegram Input
  -> Aester Intent Router
  -> Visual Branch Switch: CHAT_NORMAL
  -> CHAT NORMAL - HTTP Request to Aester
  -> Normalize Final Telegram Response
  -> Send Final Telegram Message
```

HTTP Request:

```text
POST http://localhost:9999/api/chat
```

Body:

```json
{
  "message": "{{ $json.message.text }}",
  "source": "telegram",
  "user": "Luciano"
}
```

No se cambio `/api/chat`, modelos, memoria, personalidad, UI, voz, safeGenerate ni acciones locales.

## Rama Web Search

Estado:

`placeholder seguro`

Motivo:

El workflow existente `Aester Web Search` queda intacto. No se copio su logica dentro del Orchestrator porque contiene configuracion sensible en su HTTP Request. Para no duplicar secretos ni romper Web Search, la rama responde:

```text
Mi rey, detecte que esto necesita Internet. La rama Web Search esta preparada, pero falta terminar la conexion dentro del Orchestrator.
```

Conexion futura recomendada:

- Crear una version segura de `Aester Web Search` con `Execute Workflow Trigger`.
- Pasar entrada:

```json
{
  "busqueda": "{{ $json.rawText }}"
}
```

- Devolver texto resumido a `Normalize Final Telegram Response`.

## Rama Google Drive

Estado:

`placeholder seguro`

Motivo:

La base n8n solo tiene credencial `telegramApi`. No hay credencial Google Drive/Google OAuth registrada.

Respuesta actual:

```text
Mi rey, detecte que quieres usar Drive. La rama ya esta preparada, pero falta conectar la credencial de Google Drive en n8n.
```

Conexion futura:

1. Crear credencial Google Drive en n8n.
2. Reemplazar `DRIVE - Placeholder Response` por nodo Google Drive.
3. Operacion inicial: Search/List files.
4. Usar `rawText` como busqueda.
5. Devolver lista simple de archivos a `Normalize Final Telegram Response`.

## Rama Apps / AppSheet Future

Estado:

`placeholder seguro`

Detecta Pomodoro, estudio, temporizador, foco, concentracion, finanzas, plata y gastos.

Respuesta actual:

```text
Mi rey, esta sera la zona de mini apps de Aester: Pomodoro, finanzas, habitos y herramientas utiles. Todavia no la activo para no romper el flujo principal.
```

No se conecto AppSheet todavia.

## Normalizacion Final

Nodo:

`Normalize Final Telegram Response`

Todas las ramas terminan en:

```json
{
  "chatId": 5938605126,
  "telegramText": "texto final"
}
```

Lee respuestas desde:

- `telegramText`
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
- `response`
- `answer`
- `message`

Fallback unico:

```text
Mi rey, recibi tu mensaje, pero esa rama todavia no devolvio una respuesta clara.
```

Nunca deberia enviar `undefined`, `=`, texto vacio ni JSON crudo.

## Salida Telegram

Nodo:

`Send Final Telegram Message`

Configuracion:

```text
Chat ID: ={{ $json.chatId }}
Text: ={{ $json.telegramText }}
Append Attribution: false
```

Hay una sola salida final Telegram en el Orchestrator.

## Como Probar Telegram

Estado actual recomendado:

1. Mantener `Aester telegram` activo.
2. Mantener `Aester Main Orchestrator` inactivo hasta revisar el canvas.
3. Para probar el Orchestrator en vivo, abrir n8n y hacer una ventana de cambio controlada:
   - desactivar `Aester telegram`;
   - activar `Aester Main Orchestrator`;
   - enviar pruebas por Telegram;
   - si algo falla, desactivar el Orchestrator y reactivar `Aester telegram`.

Pruebas esperadas:

```text
Aester, me escuchas?
```

Debe entrar a `CHAT_NORMAL` y responder con Aester real.

```text
Aester, busca noticias importantes de Chile hoy.
```

Debe entrar a `WEB_SEARCH` y devolver placeholder claro.

```text
Aester, busca en Drive mi documento de trasplantes.
```

Debe entrar a `DRIVE` y explicar que falta la credencial Google Drive.

```text
Aester, necesito un Pomodoro.
```

Debe entrar a `APPS_FUTURE` y devolver placeholder claro.

```text
hola
```

Debe entrar a `CHAT_NORMAL`.

## Validar Ejecuciones

En n8n -> Executions, revisar para cada prueba:

- `Telegram Trigger` verde.
- `Prepare Telegram Input` verde.
- `Aester Intent Router` verde.
- `Visual Branch Switch` verde.
- Rama correcta verde.
- `Normalize Final Telegram Response` verde.
- `Send Final Telegram Message` verde.

## Como Iniciar Cloudflare

Abrir PowerShell:

```powershell
cloudflared tunnel --url http://localhost:5678
```

Copiar la URL HTTPS activa, por ejemplo:

```text
https://nombre-activo.trycloudflare.com
```

## Como Iniciar n8n con WEBHOOK_URL

En PowerShell:

```powershell
$env:WEBHOOK_URL="https://nombre-activo.trycloudflare.com/"
$env:NODE_OPTIONS="--use-system-ca"
$env:N8N_DIAGNOSTICS_ENABLED="false"
npx n8n
```

Si se cambia la URL de Cloudflare, reiniciar n8n con el nuevo `WEBHOOK_URL` y reactivar el workflow que debe recibir Telegram.

## Errores Comunes

- Telegram no responde: n8n no esta corriendo o Telegram apunta a un webhook viejo.
- Telegram responde desde el workflow viejo: `Aester telegram` sigue activo y el Orchestrator esta inactivo.
- Error TLS al activar Telegram: iniciar con `NODE_OPTIONS="--use-system-ca"`.
- Web Search no ejecuta busqueda real: la rama esta en placeholder para no duplicar secretos.
- Drive no lista archivos: falta credencial Google Drive en n8n.
- Respuesta vacia: revisar `Normalize Final Telegram Response`.

## Rollback

Rollback rapido:

1. Desactivar `Aester Main Orchestrator`.
2. Activar `Aester telegram`.
3. Reiniciar n8n con el `WEBHOOK_URL` correcto.

Rollback desde backup:

```powershell
n8n import:workflow --input="D:\Aester\Aester_Activo\docs\n8n-backups\Aester telegram - BEFORE MAIN ORCHESTRATOR.json" --projectId=3w6GuRO4Zyv3C5nb
```

Si se requiere restaurar base completa, detener n8n y restaurar:

```text
D:\Aester\Aester_Activo\docs\n8n-backups\database-before-main-orchestrator.sqlite
```

como:

```text
C:\Users\salaz\.n8n\database.sqlite
```

No borrar los backups existentes.
