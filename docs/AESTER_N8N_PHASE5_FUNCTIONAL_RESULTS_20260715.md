# Aester n8n - resultados funcionales de Fase 5

Fecha: 2026-07-15 (America/Santiago)

## Ruta validada

Las pruebas recorrieron el registro canonico del backend, `Aester Secure Gateway` y el webhook local de n8n. Ninguna prueba uso el webhook de n8n desde Cloudflare ni expuso el editor o la API administrativa.

## Caida honesta comprobada

El primer intento real de Gmail alcanzo n8n y devolvio HTTP 503 porque el cliente OAuth anterior habia sido eliminado. El backend conservo `ok=false`, identifico `gmail_list` y no transformo el fallo en una respuesta de exito ni en una bandeja vacia ficticia.

## Resultado real final

| Frase natural | Ruta/accion canonica | Parametros saneados | HTTP | Resultado observable |
| --- | --- | --- | ---: | --- |
| `Revisa mi correo` | `n8n_action` / `gmail_list` | `query=in:inbox`, `limit=10` | 200 | 10 elementos reales |
| `Muestrame el calendario` | `n8n_action` / `google_calendar_list` | ventana UTC del dia local | 200 | 0 eventos reales; consulta ejecutada correctamente |
| `Muestra mis archivos de Drive` | `n8n_action` / `google_drive_list` | `trashed=false`, `limit=20` | 200 | 20 elementos reales |

La primera invocacion del caso Calendar en el arnes final fue descartada: Windows PowerShell sustituyo la `e` acentuada por `?` antes de entregar el texto al backend, por lo que n8n nunca se ejecuto. Se corrigio el transporte con una secuencia Unicode y la frase correcta produjo la evidencia indicada arriba.

Los reportes y la salida de consola registraron solo accion, parametros no sensibles, codigos HTTP y cantidades. No se imprimieron remitentes, asuntos, eventos, nombres de archivos, tokens ni secretos.

## Idempotencia real

Se envio dos veces el mismo cuerpo `gmail_list` con igual `request_id` y `turn_id`:

- Primera entrega: HTTP 200, un resultado real solicitado con limite 1.
- Segunda entrega: HTTP 409, `DUPLICATE_TURN_ID`.
- Contador de duplicados del Gateway: incremento exacto de 1.

La segunda entrega no alcanzo n8n.

## Regresion previa al vivo

`node --test server/aester/tests/aester_n8n_routing.test.js server/aester/tests/secure_gateway_phase4_negative.test.js`

Resultado: 2/2 archivos de prueba aprobados. n8n, Gateway y backend respondieron HTTP 200 en sus endpoints locales de salud antes de la prueba real.

## Backups relacionados

- `C:\Users\salaz\.aester-secure-backups\phase5_20260715_150718`
- `C:\Users\salaz\.aester-secure-backups\phase5_live_20260715_151246`
- `C:\Users\salaz\.aester-secure-backups\gmail_oauth_repair_20260715_152123`
- `C:\Users\salaz\.aester-secure-backups\oauth_after_redirect_20260715_154845`
