# Aester + n8n — Fase 8: vigilancia continua en Orion

Fecha: 2026-07-15
Estado: validado

## Integracion

La vigilancia se incorporo al Orion Core existente mediante `orion/n8n_monitor.py`. No se creo un proceso o daemon separado: el modulo corre dentro de `orion_watcher.py`, participa en las inspecciones por alcance y usa el mismo sistema de reportes de Orion.

El bridge de Aester acepta ademas la orden `Orion, revisa n8n y Cloudflare` y la limita al nuevo scope `n8n`.

El intervalo queda en 180 segundos. Con dos chequeos consecutivos, una caida sostenida genera aviso aproximadamente a los 6 minutos; al mismo tiempo evita consultas agresivas contra n8n, SQLite, Gateway y Cloudflare.

## Cinco sondas

| Sonda | Evidencia / criterio | Estado real |
| --- | --- | --- |
| Salud n8n | `GET http://127.0.0.1:5678/healthz` | OK |
| Fallos recientes | SQLite `mode=ro`, ventana 30 min, umbral 35% con muestra minima | OK |
| Google OAuth | 4 tipos esperados, metadata reciente y marca de prueba viva | OK; no se leyo el campo cifrado `data` |
| Gateway + Cloudflare | Health local y `GET /healthz` en quick tunnel validado | OK |
| Webhook canonico | Deltas de aceptadas, rechazadas, limites, duplicados y errores downstream | OK |

Tras una accion real de clima, el Gateway registro el delta sanitizado:

```text
accepted=1
canonicalAccepted=1
rejected=0
downstreamErrors=0
traffic_state=expected
```

## Politica de avisos

- Primer chequeo malo: queda pendiente, sin aviso.
- Segundo chequeo malo consecutivo: emite un problema breve y accionable.
- Problema persistente: el modulo conserva estado degradado, pero no repite el aviso antes de 30 minutos.
- Tras 30 minutos: puede reiterar el aviso si sigue activo.
- Recuperacion: reinicia el contador; una falla futura vuelve a necesitar dos chequeos.
- Estado persistente: `orion/reports/n8n_monitor_state.json`, escrito atomicamente e ignorado por Git.

El secreto del Gateway se usa solo en memoria para autenticar el endpoint local `/internal/status`. Los reportes incluyen unicamente contadores; no registran el header ni el valor. La sonda Google consulta `type` y `updatedAt`, nunca `data`.

## Validacion

- Suite Orion historica + nueva: 18/18 aprobada (los 13 casos originales siguen correctos).
- Gateway y barreras: 4/4 suites aprobadas, incluida la nueva telemetria para Orion.
- Bridge Orion: 1/1 suite aprobada con 8 frases, incluido el scope `n8n`.
- Watcher real: 8 modulos en 879 ms; `n8n_monitor=ok`, 5 sondas, 0 problemas.
- Gateway reiniciado de forma aislada; health local HTTP 200 y Cloudflare HTTP 200.

## Backup

Los archivos existentes tocados se respaldaron antes de editar bajo `C:\Users\salaz\.aester-secure-backups\phase8_orion_n8n_20260715_163837`.
