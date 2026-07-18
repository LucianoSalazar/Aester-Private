# Fase 4 — Pruebas negativas obligatorias

Fecha de ejecucion: 2026-07-14

## Resultado

Todas las barreras aprobaron. Ninguna solicitud rechazada alcanzo backend, n8n ni Google Bridge.

| Caso | Estado esperado | Estado observado | Downstream |
|---|---:|---:|---|
| Ruta interna sin `X-Aester-Secret` | 401 | 401 | 0 llamadas |
| Ruta interna con secreto incorrecto | 401 | 401 | 0 llamadas |
| Ruta interna a traves de proxy | 403 | 403 | 0 llamadas |
| Telegram sin secreto | 401 | 401 | 0 llamadas |
| Telegram con secreto incorrecto | 401 | 401 | 0 llamadas |
| Usuario fuera de allowlist | 403 | 403 | 0 llamadas |
| Chat fuera de allowlist | 403 | 403 | 0 llamadas |
| JSON malformado | 400 | 400 | 0 llamadas |
| Payload mayor de 256 KiB | 413 | 413 | 0 llamadas |
| URL interna en parametros de accion | 400 | 400 | 0 llamadas |
| URL de metadata cloud en payload Google | 400 | 400 | 0 llamadas |
| `update_id` repetido | 409 | 409 | sin segunda ejecucion |
| `turn_id` repetido | 409 | 409 | sin segunda ejecucion n8n |
| Solicitud Telegram numero 21 en 60 s | 429 | 429 | 0 llamadas adicionales |

## Superficie publica real por Cloudflare

| Ruta | HTTP observado |
|---|---:|
| `/healthz` | 200 |
| `/` | 404 |
| `/rest/workflows` | 404 |
| `/api/v1/workflows` | 404 |
| `/webhook/aester-action` | 404 |
| `/internal/status` a traves de Cloudflare | 403 |

El tunel termina en `127.0.0.1:8787`, no en n8n. El webhook oficial de Telegram quedo verificado en `/webhook/telegram`, sin actualizaciones pendientes y sin ultimo error informado por Telegram.

Comando de regresion:

```powershell
node --test server/aester/tests/secure_gateway_phase1.test.js server/aester/tests/secure_gateway_phase2.test.js server/aester/tests/secure_gateway_phase3.test.js server/aester/tests/secure_gateway_phase4_negative.test.js
```
