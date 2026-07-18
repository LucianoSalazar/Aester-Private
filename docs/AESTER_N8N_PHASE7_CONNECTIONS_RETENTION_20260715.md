# Aester + n8n — Fase 7: conexiones adicionales y retención

Fecha: 2026-07-15
Estado: validado

## Resultado

La única conexión adicional que ya dispone de una ruta n8n remota y segura es clima. Spotify y YouTube continúan como herramientas locales que abren búsquedas controladas; no se añadieron credenciales ni permisos de terceros. Las funciones periodísticas existentes combinan la búsqueda web local con Google Workspace, ya protegido en la Fase 6.

## Pruebas reales y de contrato

| Área | Evidencia | Resultado |
| --- | --- | --- |
| Clima | `POST /api/chat` → `n8n_action/weather_request` | Correcto; devolvió datos actuales de Santiago mediante n8n |
| Búsqueda periodística | `POST /api/chat` → `LOCAL/web_search` | Correcto; respuesta no vacía y sin error |
| Spotify | Router y registro de herramientas | Búsqueda local segura; no afirma reproducción ni usa secreto n8n |
| YouTube | Router y registro de herramientas | Búsqueda local segura; no afirma reproducción ni usa secreto n8n |
| Workflows n8n | Inventario SQLite de solo lectura | 3 activos: Web Search, Main Orchestrator y Google Bridge |
| Credenciales n8n | Conteo por tipo, sin leer datos | Solo Gmail, Docs, Calendar, Drive, Telegram y autenticación HTTP esperadas |

No se abrió Spotify ni YouTube durante la validación porque hacerlo alteraría la sesión gráfica del usuario y esas acciones son explícitamente locales. Sus contratos se verificaron de forma determinista.

## Retención n8n

La configuración efectiva y documentada queda así:

- Poda habilitada.
- Edad máxima: 168 horas (7 días).
- Máximo: 1000 ejecuciones.
- Poda suave cada 5 minutos.
- Poda física cada 15 minutos, respetando el buffer interno de n8n.
- Ejecuciones exitosas: no guardar datos.
- Ejecuciones fallidas: guardar para diagnóstico.
- Progreso y ejecuciones manuales: no guardar.

Tras reiniciar únicamente n8n, `/healthz` respondió HTTP 200. El primer ciclo de poda suave marcó como eliminadas las ejecuciones finalizadas con más de 168 horas; dejaron de aparecer como ejecuciones visibles. No se editó SQLite manualmente.

## Secretos y superficie

- `.env` permanece ignorado por Git; el único archivo de entorno versionado es `.env.example` con valores vacíos o no secretos.
- El escaneo del historial versionado actual encontró 0 refresh tokens Google, access tokens Google, claves API Google, llaves privadas o URLs con credenciales embebidas.
- Las definiciones OAuth mínimas siguen con `checked=4` y `drifted=0`.
- n8n local, Secure Gateway y el endpoint público del túnel respondieron HTTP 200.
- No se agregaron tokens de Spotify, YouTube, clima ni proveedores periodísticos.

## Pruebas automatizadas

- Suite consolidada de conexiones y retención: 1/1 aprobada.
- Suites de routing Spotify/YouTube, búsqueda web y routing n8n: 4/4 aprobadas.

## Backup

Antes de ajustar la frecuencia de poda se guardaron `.env`, `.env.example`, el lanzador y `database.sqlite` bajo `C:\Users\salaz\.aester-secure-backups\phase7_retention_20260715_162848`.
