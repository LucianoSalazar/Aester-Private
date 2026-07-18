# Aester + n8n — Cierre definitivo de seguridad, funcionamiento y Orion

Fecha: 2026-07-15
Rama: `codex/aester-n8n-tool-routing`
Estado: completado

## Estado vivo final

| Componente | Resultado |
| --- | --- |
| Backend Aester `127.0.0.1:9999` | HTTP 200 |
| n8n `127.0.0.1:5678/healthz` | HTTP 200 |
| Secure Gateway `127.0.0.1:8787/healthz` | HTTP 200 |
| Quick tunnel Cloudflare `/healthz` | HTTP 200 |
| Workflows n8n activos | 3 |
| Tipos de credencial esperados | 6 |
| Scopes Google | 4 definiciones revisadas, 0 drift |
| Ejecuciones completadas visibles con mas de 168 h | 0 |
| Ejecuciones `running` obsoletas con mas de 30 min | 0 |
| Orion n8n | `ok`, 5 sondas, 0 problemas, 0 avisos |

## Seguridad cerrada

La ruta externa queda:

```text
Internet / Telegram
        |
        v
Cloudflare quick tunnel
        |
        v
Secure Gateway :8787
        |
        +--> Backend Aester :9999
        |
        +--> webhook canonico n8n :5678 (loopback)
```

n8n no se publica directamente. El editor, REST administrativa, API y webhooks internos no atraviesan Cloudflare.

| Prueba negativa | Resultado |
| --- | --- |
| Ruta no expuesta / editor / REST administrativa | HTTP 404 |
| Ruta interna recibida a traves de proxy | HTTP 403 |
| Secreto interno ausente o incorrecto | HTTP 401 |
| Secreto Telegram incorrecto | HTTP 401 |
| Usuario o chat Telegram fuera de allowlist | HTTP 403 |
| JSON malformado | HTTP 400 |
| Payload excesivo | HTTP 413 |
| Campo URL arbitrario / intento SSRF | HTTP 400 |
| `turn_id` o `update_id` duplicado | HTTP 409, sin segunda llamada downstream |
| Conflicto de idempotencia | HTTP 409 |
| Exceso de tasa | HTTP 429 |

Los esquemas son estrictos, los redirects downstream se rechazan, las llamadas internas exigen secreto constante-tiempo y loopback real, y los logs filtran campos de secreto/token/autorizacion.

## Funcionamiento real y honesto

| Accion | Resultado real |
| --- | --- |
| Clima Santiago | `n8n_action/weather_request`, HTTP 200, datos actuales |
| Gmail lectura | HTTP 200, 10 resultados reales |
| Calendario lectura | HTTP 200, respuesta real valida |
| Drive lectura | HTTP 200, 20 resultados reales |
| Idempotencia Gmail | Primera HTTP 200; repetida HTTP 409; una sola ejecucion downstream |
| Borrador Gmail | HTTP 200, `draftId` presente, `sent=false` |
| Evento Calendar temporal | Crear HTTP 200; eliminar HTTP 200; limpieza confirmada |
| Documento temporal | Crear HTTP 200; mover a papelera HTTP 200, `trashed=true` |
| Archivo Drive temporal | Crear HTTP 200; mover a papelera HTTP 200, `trashed=true` |

Las respuestas de Aester ya no afirman exito si n8n o Google fallan. Las escrituras requieren confirmacion explicita. `gmail_send` sigue fuera de la allowlist; solo se permite crear borradores. Docs y Drive usan papelera reversible por `PATCH {trashed:true}`, nunca borrado permanente.

Spotify y YouTube permanecen como herramientas locales de busqueda segura, sin prometer autoplay y sin nuevas credenciales. La busqueda periodistica existente funciona por la ruta local/web y puede combinar Google Workspace ya protegido.

## Google OAuth minimo

| Credencial | Scopes exactos |
| --- | --- |
| Gmail | `gmail.readonly`, `gmail.compose` |
| Google Docs | `documents`, `drive.file` |
| Google Calendar | `calendar.events` |
| Google Drive | `drive.metadata.readonly`, `drive.file` |

Las cuatro credenciales tienen refresh token verificado. Los tokens nunca se incorporaron a Git, informes o logs. El lanzador ejecuta el verificador de scopes antes de n8n para corregir drift causado por una futura actualizacion global.

## Retencion

- Edad maxima: 168 horas.
- Maximo: 1000 ejecuciones.
- Poda suave: cada 5 minutos.
- Poda fisica: cada 15 minutos, respetando el buffer interno de n8n.
- Exitos: no guardar datos.
- Errores: conservar para diagnostico.
- Progreso y ejecuciones manuales: no guardar.

La prueba real marco 169 ejecuciones antiguas para eliminacion y dejo cero ejecuciones completadas antiguas visibles. No se edito SQLite manualmente.

## Orion continuo

Orion corre cada 180 segundos dentro de su watcher existente y revisa:

1. salud de n8n;
2. tasa de fallos reciente;
3. vigencia estructural/operativa de las cuatro credenciales Google sin leer `data`;
4. Secure Gateway y quick tunnel Cloudflare;
5. trafico esperado contra rechazos anómalos del webhook.

El primer chequeo malo no avisa. El segundo consecutivo emite un aviso breve. Mientras persiste, el mismo aviso no se repite antes de 30 minutos. Una recuperacion reinicia el contador. La suite Orion paso de 13 a 18 casos, manteniendo los 13 originales verdes.

La orden manual disponible es:

```text
Orion, revisa n8n y Cloudflare
```

## Commits en orden

Commits de este trabajo:

1. `4c57dea` — Fase 0: auditar seguridad y contrato n8n
2. `1139ca7` — Fase 1: construir Aester Secure Gateway
3. `6a02c8a` — Fase 2: restringir n8n y tunel al Gateway
4. `5fc96c0` — Fase 3: aislar Google Bridge y cortar fallos
5. `65eeecd` — Fase 4: verificar barreras negativas del Gateway
6. `9883c00` — Fase 5: enrutar acciones reales por Gateway y n8n
7. `d8ea6d1` — Fase 6: renovar Google y añadir papelera reversible
8. `5c61683` — Fase 7: validar conexiones y retencion n8n
9. `37067fc` — Fase 8: integrar vigilancia n8n en Orion

Durante la ejecucion aparecieron intercalados `b412161` y `1b2320b`, pertenecientes a trabajo paralelo de hotword. Esta tarea no modifico ni revirtio Presence, hotword o STT.

## Prueba manual en menos de 5 minutos

Desde PowerShell en `D:\Aester\Aester_Activo`:

```powershell
Invoke-RestMethod http://127.0.0.1:5678/healthz
Invoke-RestMethod http://127.0.0.1:8787/healthz
$u = (Get-Content .\runtime\cloudflare_url.txt -Raw).Trim()
(Invoke-WebRequest -UseBasicParsing "$u/healthz").StatusCode
try { (Invoke-WebRequest -UseBasicParsing "$u/rest/workflows").StatusCode } catch { $_.Exception.Response.StatusCode.value__ }
node .\scripts\enforce_n8n_google_scopes.js --check
```

Resultados esperados: salud local correcta, Cloudflare `200`, REST administrativa publica `404`, y scopes `checked=4`, `drifted=0`.

En el chat de Aester, probar:

```text
Dime el clima actual de Santiago usando n8n.
Revisa mi correo.
Orion, revisa n8n y Cloudflare.
```

Resultados esperados: clima y Gmail por `n8n_action`, y Orion con cinco sondas. Para comprobar el guard de escritura sin crear nada, escribir `Crea un documento de prueba en Google Docs` y verificar que Aester pida confirmacion; no confirmar.

## Backups y nota del arbol de trabajo

Los backups puntuales estan fuera del repositorio bajo `C:\Users\salaz\.aester-secure-backups\`. El arbol conserva numerosos cambios previos y paralelos no relacionados; no fueron limpiados, revertidos ni incluidos en los commits de estas fases.
