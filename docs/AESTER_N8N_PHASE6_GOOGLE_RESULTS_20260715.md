# Aester + n8n — Fase 6: Google real y acciones reversibles

Fecha: 2026-07-15
Estado: validado

## Resultado

Las cuatro credenciales OAuth de Google usadas por n8n quedaron renovadas y verificadas con scopes mínimos. Las operaciones de lectura y las escrituras reversibles circularon por la ruta canónica de Aester hacia n8n. No se habilitó envío de correo ni borrado permanente.

## Scopes verificados

| Credencial | Scopes exactos |
| --- | --- |
| Gmail | `gmail.readonly`, `gmail.compose` |
| Google Docs | `documents`, `drive.file` |
| Google Calendar | `calendar.events` |
| Google Drive | `drive.metadata.readonly`, `drive.file` |

La verificación confirmó refresh token en las cuatro credenciales. Los valores secretos no se incluyeron en logs, informes ni commits. El lanzador ejecuta ahora `scripts/enforce_n8n_google_scopes.js --apply` antes de n8n para restaurar estas definiciones mínimas tras una actualización del paquete global. El modo `--check` terminó con `checked=4` y `drifted=0`.

## Pruebas reales sanitizadas

| Acción | Resultado real | Limpieza / seguridad |
| --- | --- | --- |
| Listar Gmail | HTTP 200, resultados reales | Solo lectura |
| Crear borrador Gmail | HTTP 200, `draftId` presente, `sent=false` | El borrador se conserva como prueba reversible; no existe acción canónica para enviarlo |
| Listar calendario | HTTP 200 | Solo lectura |
| Crear evento | HTTP 200, `eventId` presente | Requirió confirmación explícita |
| Eliminar evento temporal | HTTP 200 | Limpieza confirmada; consulta posterior sin coincidencias |
| Crear documento | HTTP 200, `documentId` presente | Requirió confirmación explícita |
| Mover documento temporal a papelera | HTTP 200, `trashed=true` | `PATCH` reversible; nunca borrado permanente |
| Listar Drive | HTTP 200, resultados reales | Solo lectura |
| Crear archivo de texto temporal | HTTP 200, `fileId` presente | Requirió confirmación explícita |
| Mover archivo temporal a papelera | HTTP 200, `trashed=true` | `PATCH` reversible; nunca borrado permanente |

Las consultas posteriores de elementos temporales no enviados a papelera devolvieron HTTP 200 y cero coincidencias.

## Intentos controlados y correcciones

- El primer intento de mover el archivo temporal de Drive a papelera devolvió HTTP 503 dentro del workflow. Se reemplazó la operación por la API exacta de Drive `PATCH {trashed:true}` con la credencial predefinida. El segundo y último intento terminó HTTP 200.
- La primera consulta vacía posterior devolvió HTTP 503 porque n8n no emitía ningún item. Se activó `alwaysOutputData` y se filtraron items sin identificador. La segunda prueba terminó HTTP 200 con lista vacía.
- Dos bloqueos locales previos se debieron al detector genérico de secretos interpretando IDs opacos o un nombre largo como credenciales. No hubo llamada externa. La vista de seguridad ahora enmascara únicamente los IDs de recurso de las acciones de papelera; el valor real sigue llegando intacto al workflow.

## Controles incorporados

- Las escrituras quedan en `pending_confirmation` salvo una frase explícita como `confirmo` o `autorizo`.
- `gmail_send` permanece fuera de la allowlist canónica.
- Los esquemas del Gateway son estrictos y no aceptan URL arbitraria.
- Docs y Drive solo permiten mover a papelera mediante IDs opacos; no existe borrado permanente.
- Los generadores de ambos workflows fueron ejecutados dos veces y produjeron hashes SHA-256 idénticos.
- Pruebas finales: 3 suites, 3 aprobadas, 0 fallidas.

## Backups locales

Los backups previos a OAuth, scopes y cambios reversibles se guardaron fuera del repositorio bajo `C:\Users\salaz\.aester-secure-backups\`. No contienen material destinado al commit.
