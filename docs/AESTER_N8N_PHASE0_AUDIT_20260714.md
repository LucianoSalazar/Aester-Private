# Aester n8n - Fase 0: diagnostico combinado

Fecha local: 2026-07-14 (America/Santiago)

## Alcance observado

- Repositorio y runtime real: `D:\Aester\Aester_Activo`.
- n8n 2.21.7 escucha en `127.0.0.1:5678` y responde `200` en `/healthz`.
- El editor de n8n responde localmente y `/rest/workflows` exige autenticacion (`401`).
- El backend Aester escucha actualmente en todas las interfaces (`[::]:9999`).
- El iniciador vigente configura Cloudflare directamente contra `localhost:5678`; cuando el tunel esta activo, esa topologia publica todo n8n y no solo un webhook.
- La URL Quick Tunnel guardada no resuelve y no existe un proceso `cloudflared` activo durante esta auditoria.

## Workflows y credenciales (sin revelar secretos)

Workflows activos observados en la base local:

- `Aester Main Orchestrator`: Telegram Trigger y webhook `POST /webhook/aester-action`.
- `Aester Google Workspace Cloud Bridge`: webhook `POST /webhook/aester-google-workspace-cloud-bridge`.
- `Aester Web Search`: webhook `POST /webhook/aester`.

Credenciales registradas en n8n: Telegram, Google Drive, Google Docs, Google Calendar y Gmail. La existencia de un registro no demuestra vigencia OAuth; esa vigencia debe probarse mediante operaciones reales.

## Hallazgos de seguridad

1. Cloudflare apunta al puerto completo de n8n en vez de terminar en un gateway con allowlist de rutas.
2. El webhook `aester-action` no valida por si mismo `X-Aester-Secret`; el cliente envia la cabecera, pero el workflow actual no la comprueba.
3. No existe validacion oficial del `secret_token` de Telegram, allowlist de `user_id`/`chat_id`, rate limit por chat ni idempotencia de `update_id` antes de procesar el mensaje.
4. El backend esta enlazado a todas las interfaces.
5. Google Bridge es local, pero carece de autenticacion interna, usa un timeout de 25 segundos, no tiene circuit breaker y no declara una politica de redirects.
6. Los workflows guardan datos completos de ejecuciones exitosas y fallidas sin una politica acotada de poda en el iniciador.
7. Se detectaron patrones de secretos en 23 artefactos de exportacion/backup dentro del arbol del proyecto, incluidos JSON y bases SQLite historicas. No se imprimieron los valores en este informe. Deben salir del repositorio y quedar ignorados.

## Hallazgos funcionales

- El contrato canonico del backend ya envia `parameters`; el orquestador acepta `parameters`, `params` o `payload`, por lo que el mismatch conocido esta parcialmente tolerado, pero existen rutas antiguas que aun construyen `payload` directamente.
- El cliente backend comprueba el codigo HTTP y `payload.success === false` antes de afirmar exito.
- El registro canonico contiene creacion de Docs, borrador Gmail y creacion Calendar, pero no contiene lectura Gmail, consulta Calendar ni listado Drive.
- Los alias naturales `revisa mi correo` y `muestrame el calendario` no llegan a acciones n8n de lectura canonicas. La ruta Google Workspace paralela puede producir respuestas locales/pending y contiene una afirmacion incorrecta de que las credenciales n8n estan auditadas siempre.
- Google Bridge ya implementa `calendar_list`, pero no esta expuesto en el Action API canonico. No implementa listado limitado de Gmail ni listado general limitado de Drive.
- Hay ejecuciones recientes exitosas del orquestador y del bridge, ademas de errores historicos del bridge. El estado `success` de n8n no basta para afirmar exito Google: se exigira un identificador o una lista real verificable.

## Decisiones para las fases siguientes

- Gateway local en `127.0.0.1:8787`, con una unica ruta publica de Telegram y rutas internas autenticadas para n8n/Google.
- Limite Telegram: 20 requests por minuto por `chat_id`, con burst suficiente para una conversacion normal y bloqueo de rafagas automatizadas.
- Idempotencia: 10 minutos para `update_id` y `turn_id`.
- Payload Telegram maximo: 256 KiB; texto maximo: 4096 caracteres.
- Google Bridge: timeout de 8 segundos, apertura del circuito tras 3 fallos consecutivos y enfriamiento de 30 segundos.
- Retencion n8n: maximo 7 dias o 1000 ejecuciones; no guardar datos completos de ejecuciones exitosas.
- Orion: sondeo cada 180 segundos, alerta tras 2 fallos consecutivos y cooldown de 30 minutos.

Este documento no declara ninguna integracion como funcional hasta que las pruebas negativas y las operaciones reales de las fases posteriores produzcan evidencia observable.
