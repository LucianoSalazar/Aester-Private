# Auditoría semántica — Fase 4: resultado operacional verificable

Fecha: 2026-07-14

## Causa real confirmada

El ejecutor de acciones consideraba suficiente que `rundll32.exe` terminara sin error. Después, la capa de personalidad convertía ese resultado de despacho en frases como "abrí Spotify" o "abrí YouTube". La ejecución anterior de `open_spotify_search` había quedado registrada como exitosa aunque no existía ningún proceso `Spotify.exe` inmediatamente después.

## Corrección mínima

- Se añadió una verificación central posterior al handler y anterior a la respuesta.
- Se separan `effect_observed`, `dispatch_confirmed`, `verification_failed` y `dry_run`.
- Spotify por URI exige observar `Spotify.exe`; si no aparece, la acción falla de forma honesta.
- Un fallback web o YouTube solo confirma que Windows aceptó el despacho al navegador; no afirma que una pestaña esté visible.
- Crear documentos, carpetas o mover elementos exige observar el destino en el sistema de archivos.
- El resultado de verificación queda incluido en la respuesta HTTP y en los datos enviados al logger.
- La caché de idempotencia solo conserva resultados que pasaron la verificación.

## Evidencia antes/después

| Caso | Antes | Después |
|---|---|---|
| Spotify sin proceso observable | éxito y "abrí Spotify" | `verification_failed`; no afirma apertura |
| Spotify real, prueba viva única | no había `Spotify.exe` | aparecieron PID 9468 y 32160; estado `effect_observed` |
| YouTube/navegador | afirmaba "abrí YouTube" | `dispatch_confirmed`; declara explícitamente que no puede confirmar la pestaña |
| Archivo/carpeta | confiaba en el handler | verifica tipo y existencia del destino |
| Simulación | podía mezclarse con éxito real | `dry_run`, `observed: false` |

Respuesta viva registrada para Spotify:

```json
{
  "ok": true,
  "state": "effect_observed",
  "message": "Spotify esta en ejecucion y Windows acepto la busqueda; no afirmo que la vista haya cambiado sin observarla."
}
```

La prueba no afirma que la vista interna de Spotify cambiara, porque Aester no inspecciona su UI.

## Validación

- `node server/aester/tests/outcome_verifier.test.js`: OK.
- `node server/aester/tests/safe_actions.test.js`: OK.
- Contrato HTTP con `open_youtube_search` en `dry_run`: HTTP 200, `verification.kind = dry_run`, `observed = false`.
- Prueba viva de Spotify: una ejecución; proceso observado y mensaje limitado a lo realmente comprobable.

No se modificaron n8n, Telegram, Cloudflare, credenciales ni el respaldo de OneDrive.
