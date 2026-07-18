# Fase 11 — regresión y cierre

Fecha: 2026-07-16
Rama: `memoria-repair-fase-11-regresion-cierre`
Backup previo: `D:\Aester\Backups\memory-repair-fase-11-2026-07-16_184301` (8.889 archivos, 790.284.685 bytes)

## Resultado

La reparación de identidad y memoria queda aprobada. Las suites relevantes, el frontend, el runtime local y las rutas protegidas se validaron sin ejecutar acciones reales destructivas, financieras o administrativas.

## Regresión automática

| Bloque | Resultado | Evidencia |
|---|---:|---|
| Memoria + identidad + SSE | 20/20 | Node test runner, concurrencia 1 |
| Acciones + integraciones | 18/18 | entorno real cargado, proveedores simulados donde había escritura |
| Secure Gateway | 5/5 | fases 1–4 + métricas Orion |
| Golden cognitivo | 60/60 | `reports/cognitive/golden_phase11_60.json` |
| Comparación unit/integration/API | 3/3 | `reports/cognitive/memory_path_comparison_phase11.json` |
| Auditoría de identidad | 0 hallazgos | código activo, JSON/JSONL y dos bases SQLite |
| Build Vite | PASS | 47 módulos transformados |
| Orion bridge | 7/7 scopes | full, bugs, memory, models y extensions |

El primer lanzamiento de dos tests n8n sin `--env-file=.env` fue bloqueado por `n8n_secret_missing`; al ejecutarlos como el runtime real, con el secret configurado, pasaron. Esto confirma que la seguridad falla cerrada y no es un defecto del proveedor.

Un fixture de web search esperaba enviar `Luciano` aunque la llamada no incluía un `user_id` verificado. Se alineó con la política de Fase 3: el webhook recibe `local-user` en esa ruta neutral, evitando transmitir identidad personal sin verificación.

## Runtime real

Se observó exactamente un listener por puerto:

- 5678: n8n;
- 8001: Vite/UI;
- 8787: Secure Gateway;
- 9999: backend Aester.

En la lectura final, `/api/cognitive-health` reportó backend, memoria, n8n y Gateway como `OPERATIONAL`. Ollama quedó `DEGRADED` aunque conectado, en modo `local_only_active` y sirviendo `qwen2.5:1.5b`; Orion quedó `DEGRADED` con su último agregado `CRITICO` por las condiciones externas descritas abajo.

## Integraciones protegidas

- Gmail: la ruta canónica de Google Workspace informa credenciales Gmail configuradas y credenciales n8n verificadas por operación real; validación de parámetros y borradores aprobada.
- Calendar, Drive y Docs: contratos, schemas, confirmaciones, reversibilidad y ruteo n8n aprobados. Drive informa `mapping_ready`.
- Clima: estado `ready`; modos y ruteo aprobados.
- Spotify: estado `ready`; controles protegidos probados con mocks.
- YouTube: contrato de acciones multimedia aprobado sin abrir ni controlar reproducción real.
- Telegram: prueba real Fase 10 con 7/7 entregas y memoria/identidad consistentes.
- n8n y Gateway: operativos en loopback; schemas, SSRF, allowlists, secrets, idempotencia, rate limit y taxonomía de errores aprobados.
- Confirmaciones/pending actions: lifecycle y trazabilidad aprobados; cero pendientes al cierre.
- Voz: endpoint de estado responde `ok`; ningún archivo de voz/STT/TTS fue modificado por los commits de memoria.

La tarjeta legacy `modules/mail` sigue mostrando `requires_config` porque usa variables `AESTER_N8N_MAIL_*` separadas que no existen. Esto no invalida la ruta canónica Gmail/Google Workspace ya configurada y no se alteró para evitar introducir otra integración.

## Orion

Orion ejecutó correctamente los siete comandos live. Su `config_validator` estaba en crítico por una referencia obsoleta a `server/aester/memory-base/memory-schema.js`, retirada en Fase 1. Se actualizó sólo su configuración para validar `server/aester/memory/memory_store.js` y auditar únicamente `data/aester/memory`.

Después del cambio:

- config validator: OK;
- memory auditor: OK, 811 registros vistos y 0 inválidos;
- model checker: OK;
- router checker: OK;
- extension checker: OK;
- performance monitor: OK;
- log analyzer: atención por errores históricos y logs sin rotación;
- n8n monitor: crítico exclusivamente porque el túnel público Cloudflare está caído; n8n y Gateway locales están OK y las cuatro credenciales Google aparecen verificadas.

No se relanzó ni reconfiguró Cloudflare porque estaba fuera del problema de memoria y requeriría coordinación externa.

## Comprobaciones finales de alcance

- `server/aester/memory-base` ya no existe como ruta activa; está respaldado en `_deprecated`.
- `data/aester/memory/facts.jsonl` y `events.jsonl` existen.
- no quedan referencias activas a `server/aester/memory-base`.
- los cambios de memoria no introdujeron `9999` en frontend/avatar.
- el árbol prohibido no fue tocado.
- los cambios concurrentes de Presence siguieron fuera de los commits de esta reparación.

## Condiciones conocidas no bloqueantes

1. Túnel público Cloudflare no disponible; loopback local operativo.
2. Ollama está conectado y operativo en modo sólo local con `qwen2.5:1.5b`, pero el health agregado clasifica ese estado como degradado.
3. Logs históricos contienen timeouts previos y Orion recomienda planificar rotación; no se truncaron para no perder evidencia.
4. El árbol compartido continúa sucio por el frente paralelo conocido y otros artefactos preexistentes; el commit de esta fase incluye sólo archivos de cierre relacionados.
