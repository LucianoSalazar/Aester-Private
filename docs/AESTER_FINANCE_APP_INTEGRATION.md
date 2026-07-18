# Aester Finance App Integration

Fecha: 2026-07-02

## Activacion oficial con Telegram

Fecha de activacion: 2026-07-02.

Workflow principal:

`Aester Main Orchestrator`

Workflow ID:

`AesterMainOrchestrator_344674767d`

Version activa publicada:

`6e1a5d34-5bf1-4ce7-a50c-79984809d2ff`

Estado en base de n8n:

- `Aester Main Orchestrator`: activo en DB y con rama Finance publicada en `workflow_history`.
- `Aester Web Search`: activo.
- `Aester telegram`: inactivo.

Backups creados antes de esta activacion:

- `D:\Aester\Aester_Activo\docs\n8n-backups\database-before-finance-official-activation-20260702-221113.sqlite`
- `D:\Aester\Aester_Activo\docs\n8n-backups\Aester Main Orchestrator - BEFORE FINANCE OFFICIAL ACTIVATION - 20260702-221113.json`

Export posterior de verificacion:

- `D:\Aester\Aester_Activo\docs\n8n-backups\Aester Main Orchestrator - AFTER FINANCE OFFICIAL ACTIVATION - 20260702-222202.json`
- `D:\Aester\Aester_Activo\docs\n8n-backups\Aester Main Orchestrator - AFTER FINANCE OFFICIAL ACTIVATION FINAL - 20260702-222605.json`

SQLite:

`PRAGMA integrity_check = ok`

### Estado real de runtime n8n

La base activa quedo correcta, pero el proceso n8n iniciado sin `WEBHOOK_URL` publico no pudo activar runtime el Telegram Trigger de `Aester Main Orchestrator`.

Log observado:

```text
Activation of workflow "Aester Main Orchestrator" did fail with error: "Bad request - please check your parameters"
Activation of workflow "Aester Main Orchestrator" did fail with error: "The connection timed out, consider setting the 'Retry on Fail' option in the node settings"
```

Interpretacion:

La rama Finance esta publicada en la version activa real de n8n, pero Telegram end-to-end requiere iniciar n8n desde el Control Center o PowerShell con una URL publica vigente:

```powershell
$env:WEBHOOK_URL="https://URL-ACTIVA.trycloudflare.com/"
$env:NODE_OPTIONS="--use-system-ca"
npx n8n
```

No se modifico Cloudflare en esta fase.

### Pruebas realizadas en esta activacion

`npm run build`: OK.

`node --check` en archivos modificados:

- `server/routes/chat.js`: OK.
- `server/aester/core.js`: OK.
- `server/aester/brain/router.js`: OK.
- `server/aester/finance/finance-tools.js`: OK.
- `server/aester/tools.js`: OK.

`node server/aester/tests/finance_tools.test.js`: OK.

Endpoints locales:

- `GET /api/status`: OK.
- `GET /api/finance/status`: OK.
- `POST /api/finance/intent`: OK.
- `POST /api/finance/handle`: OK.
- `POST /api/chat`: OK.

Pruebas por `/api/chat`:

- `Aester, abre Finance` -> `route.kind = finance_personal`, devuelve link.
- `Aester, gasté 3500 en comida` -> `route.kind = finance_personal`, registra gasto.
- `Aester, gaste 12000 en transporte` -> `route.kind = finance_personal`, registra gasto.
- `Aester, cuánto he gastado hoy` -> `route.kind = finance_personal`, devuelve resumen.
- `Aester, gasté en comida` -> devuelve mensaje de monto/categoria faltante sin registrar gasto.
- `hola` -> `route.kind = ultra_fast_local`, chat normal.
- `busca noticias de Chile hoy` -> `route.kind = web_search`.
- `Aester, busca en Drive trasplantes` -> no va a Finance; en el backend local actual cae en la ruta de busqueda existente.

Simulacion contra codigo activo de n8n:

- `Aester, abre Finance` -> `FINANCE`, `open_app`.
- `Aester, gasté 3500 en comida` -> `FINANCE`, `add_expense`, `amount = 3500`, `category = comida`.
- `Aester, gaste 12000 en transporte` -> `FINANCE`, `add_expense`, `amount = 12000`, `category = transporte`.
- `Aester, cuánto he gastado hoy` -> `FINANCE`, `summary`.
- `hola` -> `CHAT_NORMAL`.
- `busca noticias de Chile hoy` -> `WEB_SEARCH`.
- `Aester, busca en Drive trasplantes` -> `DRIVE`.

Storage local despues de pruebas explicitas:

`D:\Aester\Aester_Activo\data\aester\finance\finance_store.json`

Conteo actual:

- gastos: 5.
- total: `$34.500 CLP`.
- comida: `$10.500 CLP`.
- transporte: `$24.000 CLP`.

Nota: hay cinco gastos porque se probo registro por endpoint Finance directo, por `/api/chat` y por una verificacion final del handler. El caso de dato faltante no registro gasto.

### Archivos tocados en esta activacion

- `server/routes/chat.js`
- `server/aester/core.js`
- `server/aester/brain/router.js`
- `server/aester/finance/finance-tools.js`
- `server/aester/tools.js`
- `docs/AESTER_FINANCE_APP_INTEGRATION.md`
- Base n8n: `workflow_history` activo de `Aester Main Orchestrator`

No se tocaron UI, CSS, Vite, desktop app, voz, modelos, personalidad, memoria general, `safeGenerate`, Cloudflare, credenciales ni tokens.

## Que es Aester Finance

Aester Finance queda conectada como primera app real del ecosistema Aester para abrir la app visual, detectar intencion financiera desde Telegram/Aester, registrar gastos simples y devolver resumenes basicos.

App visual:

https://script.google.com/macros/s/AKfycbxmgPeAz7qoxqDnMb3Te9B24MW9WwiFHK7T8RbmnowrulcEFARoJwPqxZJnhjwNBeIoQQ/exec

## Auditoria de Apps Script

Pruebas no destructivas realizadas:

- GET simple: HTTP 200, pero redirige a Google Sign-In HTML.
- GET con querystring `source=aester_test&type=ping`: HTTP 200, tambien redirige a Google Sign-In HTML.
- POST dummy JSON `{ "source": "aester_test", "type": "ping", "message": "test no destructivo" }`: HTTP 401.

Resultado: la URL funciona como app visual protegida por autenticacion Google. No quedo habilitada como API publica segura para registrar gastos desde n8n.

Decision: no se fuerza POST contra Apps Script. Aester usa persistencia local y entrega el link de la app visual.

## Conexion con Telegram

Flujo activo en `Aester Main Orchestrator`:

Telegram Trigger
-> Prepare Telegram Input
-> Aester Intent Router
-> Visual Branch Switch
-> Prepare Finance Intent
-> Aester Finance App Bridge
-> Normalize Final Telegram Response
-> Send Final Telegram Message

La rama Finance usa el endpoint local:

`POST http://localhost:9999/api/finance/handle`

## Deteccion de intencion Finance

El router detecta Finance con terminos como:

- `finance`
- `aester finance`
- `finanzas`
- `gasto`
- `gastos`
- `plata`
- `dinero`
- `presupuesto`
- `registrar gasto`
- `gaste`
- `gastado`
- `ayuda con mis gastos`
- `ordenar mi plata`
- `revisar mis finanzas`
- `cuanto he gastado`
- `resumen de gastos`
- `abre finance`

`Prepare Finance Intent` produce:

```json
{
  "chatId": 5938605126,
  "rawText": "...",
  "route": "finance",
  "financeIntent": "open_app | add_expense | summary | help",
  "amount": null,
  "category": null,
  "description": null,
  "date": "YYYY-MM-DD",
  "source": "telegram"
}
```

## Datos Guardados

Storage local:

`D:\Aester\Aester_Activo\data\aester\finance\finance_store.json`

Cada gasto guarda:

```json
{
  "id": "uuid",
  "date": "YYYY-MM-DD",
  "datetime": "ISO",
  "amount": 3500,
  "currency": "CLP",
  "category": "comida",
  "description": "comida",
  "source": "telegram",
  "createdBy": "Luciano"
}
```

Operaciones disponibles:

- agregar gasto;
- resumen diario;
- resumen mensual basico;
- total diario por categoria;
- ultimos gastos en estructura interna.

No se implemento borrado en esta fase.

## Sincronizacion

Estado actual:

- Apps Script: visual/autenticado, no API publica.
- Local JSON: fuente persistente activa.
- Si en el futuro Apps Script expone un endpoint seguro, `Aester Finance App Bridge` puede sincronizar desde el storage local sin cambiar el contrato Telegram.

## Que Puede Hacer Ahora

- Abrir o enviar link de Aester Finance.
- Registrar gastos con monto y categoria.
- Consultar cuanto se gasto hoy.
- Mantener datos aunque la app visual no este abierta.
- Responder por Telegram desde la rama Finance cuando n8n este iniciado con `WEBHOOK_URL` publico vigente.
- Responder desde Aester local mediante el mismo handler.

## Que No Puede Hacer Todavia

- Sincronizar gastos con Apps Script, porque la URL requiere autenticacion Google.
- Editar Google Sheets, porque no se confirmo estructura.
- Borrar gastos.
- Hacer presupuestos avanzados o conciliacion bancaria.

## Como Probar

Telegram:

1. `Aester, necesito ayuda con mis gastos`
   - Esperado: responde con link de Aester Finance y ejemplo de registro.
2. `Aester, gaste 3500 en comida`
   - Esperado: guarda gasto local y confirma monto/categoria.
3. `Aester, gaste 12000 en transporte`
   - Esperado: guarda segundo gasto local.
4. `Aester, cuanto he gastado hoy`
   - Esperado: devuelve total diario y categorias.
5. `Aester, abre Finance`
   - Esperado: devuelve link de Apps Script.

Regresiones:

1. `hola`
   - Debe ir a Chat normal.
2. `busca noticias de Chile hoy`
   - Debe ir a Web Search.
3. `busca en Drive trasplantes`
   - Debe ir a Drive.

Prueba local ya ejecutada:

`node server/aester/tests/finance_tools.test.js`

Resultado:

`finance tools tests ok`

## Rollback

Backups creados antes de modificar n8n:

- `D:\Aester\Aester_Activo\docs\n8n-backups\Aester Main Orchestrator - BEFORE FINANCE APP - 20260702-012023.json`
- `D:\Aester\Aester_Activo\docs\n8n-backups\database-before-finance-app-20260702-012023.sqlite`

SQLite backup verificado:

`PRAGMA integrity_check = ok`

Rollback recomendado:

1. Detener n8n.
2. Restaurar `C:\Users\salaz\.n8n\database.sqlite` desde el backup SQLite.
3. Iniciar n8n con el Control Center.
4. Confirmar en logs que `Aester Main Orchestrator` y `Aester Web Search` activan.

Rollback solo de workflow:

1. Abrir n8n.
2. Importar el JSON `Aester Main Orchestrator - BEFORE FINANCE APP - 20260702-012023.json`.
3. Activar el workflow restaurado.

## Archivos y Nodos Cambiados

Codigo:

- `server/aester/finance/finance-tools.js`
- `server/routes/finance.js`
- `server/index.js`
- `server/aester/tools.js`
- `server/aester/tests/finance_tools.test.js`

n8n:

- Modificado: `Aester Intent Router`.
- Modificado: `Visual Branch Switch` de 4 a 5 salidas.
- Agregado: `07 - RAMA AESTER FINANCE`.
- Agregado: `Prepare Finance Intent`.
- Agregado: `Aester Finance App Bridge`.
- Conservado: Chat normal, Web Search, Drive y Apps futuras.

## No Tocado

- Starter V2.
- Cloudflare.
- Telegram Trigger.
- Aester Web Search.
- Rama Drive salvo preservar su salida.
- UI Desktop.
- Voz.
- Personalidad.
- Memoria general.
- Modelos.
- `safeGenerate`.
- Credenciales/tokens.
- Avast.
- `start_aester.ps1`.

## Actualizacion Behavior + Finance Hotfix 20260703-145543

Link oficial actualizado:

https://script.google.com/macros/s/AKfycbxmgPeAz7qoxqDnMb3Te9B24MW9WwiFHK7T8RbmnowrulcEFARoJwPqxZJnhjwNBeIoQQ/exec

Config central:

- `server/aester/finance/finance-config.js`
- `FINANCE_WEB_URL`
- `FINANCE_MOBILE_URL`
- `FINANCE_DEFAULT_URL`
- `getFinanceUrl(options)`
- `financeLinkStatus(options)`

Mobile adapter:

- `AESTER_FINANCE_MOBILE_URL` permite conectar una app mobile dedicada cuando exista.
- Si no existe URL mobile separada, Aester usa el mismo link oficial como fallback.
- Frases como `Aester, abre Finance en mi celular` y `link de Aester Finance mobile` deben devolver la URL mobile o el fallback claro.

Nota de proceso:

- No se modificaron workflows n8n.
- No se tocaron datos de gastos.
- No se subieron cambios a Apps Script remoto.
