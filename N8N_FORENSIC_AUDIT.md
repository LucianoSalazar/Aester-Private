# Auditoría forense de n8n en Aester

Fecha: 2026-07-11  
Rama: `codex/n8n-recovery-and-hardening`  
Commit inicial: `b1f212b82b35a3537448193a2ebf8b9ff6b7f40b`

## Fuentes de evidencia

- Base real `C:\Users\salaz\.n8n\database.sqlite`, consultada en modo read-only antes de modificarla.
- Export de los cinco workflows en `integrations/n8n_backups/pre_codex_recovery_20260711_164839`.
- Historial y ramas Git, archivos de integración, generador, cliente n8n y router local.
- Ejecuciones HTTP reales y datos de ejecución almacenados por n8n.
- Solo se inspeccionaron nombres, tipos e IDs de credenciales; no se imprimieron secretos ni tokens.

La rama `antigravity/n8n-integrations-repair` y `main` apuntaban al mismo commit `b1f212b`; todos los archivos n8n relevantes estaban sin seguimiento. Por ello no existía historial Git de esos archivos que permitiera atribuir versiones. La atribución se basa en IDs, fechas de creación, versiones, nodos y estado de la base real.

## Estado encontrado antes de la recuperación

| ID | Nombre | Creado | Estado | Relación con Aester |
|---|---|---:|---|---|
| `mIVTdJKmIWltel4i` | Aester Web Search | 2026-06-29 | activo | búsqueda web auxiliar |
| `AesterMainOrchestrator_344674767d` | Aester Main Orchestrator | 2026-07-02 | inactivo | orquestador visual original: Telegram, cerebro, chat, Drive, Finance, Docs, Gmail y Calendar |
| `AesterGoogleWorkspaceCloudBridge_f43a3d8b0c` | Aester Google Workspace Cloud Bridge | 2026-07-03 | activo | bridge auxiliar con credenciales Google |
| `aeccb8e4-0c68-4fe7-8f70-1af0835be4d9` | Aester Action Orchestrator | 2026-07-11 | activo | workflow paralelo de Antigravity en `aester-action` |
| `VeN5Hiy5ywb0qB3u` | My workflow | 2026-05-24 | inactivo | ajeno a la reparación |

El cliente `server/aester/n8n-client.js` apuntaba a `POST /webhook/aester-action`, atendido entonces por el workflow paralelo.

## Hallazgos y causa raíz

1. El orquestador original es `Aester Main Orchestrator`: es nueve días anterior al paralelo, conserva el lienzo visual numerado y contiene las ramas históricas de Aester.
2. Antigravity creó `Aester Action Orchestrator` con el ID UUID indicado arriba y lo publicó mientras despublicaba el original.
3. El contrato público enviaba `parameters`, pero `action_router.js` consumía únicamente `params`. El nodo HTTP reenviaba el objeto completo, por lo que los handlers recibían parámetros vacíos.
4. `params` inválido se convertía silenciosamente en `{}`. Una prueba confirmó que esto podía abrir YouTube con consulta vacía.
5. El router HTTP local devolvía 400 para acciones desconocidas y el proxy n8n podía envolver 409/errores de integración como HTTP 200 exitoso.
6. La confirmación aceptaba alias no booleanos (`confirmation: "yes"`), contrario al contrato exigido.
7. El flujo paralelo no implementaba idempotencia verificable y tenía una rama `daily_summary` sin conexión.
8. No se hallaron dos workflows activos atendiendo simultáneamente `aester-action` en la captura inicial; sí había dos orquestadores competidores y referencias ambiguas. Tras la recuperación existe una sola ruta de producción.
9. Web Search y Google Bridge permanecieron activos; `My workflow` permaneció inactivo. No se usó activación masiva ni se alteraron workflows ajenos.

## Decisión canónica

- Nombre: `Aester Main Orchestrator`
- ID: `AesterMainOrchestrator_344674767d`
- Webhook: `POST /webhook/aester-action`
- Archivo: `integrations/n8n_main_orchestrator.json`
- Generador: `scripts/generate_n8n_orchestrator.js`
- Cliente: `server/aester/n8n-client.js`, con ruta local canónica `http://localhost:5678/webhook/aester-action`

Se conservaron los 30 nodos originales y se añadió una sección visual inferior `12. ACTION API CANONICA`. La lista blanca local se genera desde `tool_registry.js`; n8n no acepta nombres arbitrarios. El Google Bridge continúa como workflow auxiliar, no como orquestador competidor.

El paralelo quedó renombrado a `[ARCHIVED] Aester Action Orchestrator (Antigravity)`, despublicado y respaldado. Su export de archivo vive solo en la carpeta explícita `integrations/n8n_archived` y en el respaldo previo.

## Estado final verificado

- Activos: Aester Main Orchestrator, Aester Web Search y Aester Google Workspace Cloud Bridge.
- Inactivos: workflow archivado de Antigravity y `My workflow`.
- Único propietario de `aester-action`: `AesterMainOrchestrator_344674767d` / nodo `Action API - Webhook`.
- El trigger entrante de Telegram requiere el `WEBHOOK_URL` HTTPS que ya provee el iniciador existente mediante Cloudflare Quick Tunnel. Con ese arranque, los tres workflows esperados activaron sin error.
- Credenciales presentes por metadatos: Telegram, Gmail, Google Docs, Google Calendar y Google Drive.
- Telegram funcionó en prueba privada. Gmail informa “OAuth client was deleted”; Docs y Calendar informan grant/refresh token inválido o revocado. Requieren reautorización manual y ahora producen 503, no falso éxito.
- El `.env` activo no define `N8N_WEBHOOK_SECRET`. El webhook y las pruebas directas funcionan, pero el guard de `callN8nAction` bloquea las llamadas iniciadas por el cliente Aester hasta que se configure un secreto compartido y se reinicie el backend. No se generó ni hardcodeó uno durante esta recuperación.
