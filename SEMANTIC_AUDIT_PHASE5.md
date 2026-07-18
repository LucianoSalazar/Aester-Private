# Auditoría semántica — Fase 5: registro canónico y acciones básicas

Fecha: 2026-07-14

## Corrección

UI, texto, clic, hotkey y hotword ya convergen en `/api/chat`; ahora ese recorrido consume una sola fachada canónica para:

1. Resolver alias deterministas de alta confianza.
2. Buscar el handler en el inventario canónico agregado.
3. Ejecutar mediante `action_router`.
4. Verificar el resultado antes de formar la respuesta.

Se incorporaron handlers registrados para Chrome, Gmail, Google Calendar, interfaz local, volumen, hora local y salud de n8n. El registro anterior de acciones seguras se conserva como proveedor dentro de la fachada; no se duplicó el ejecutor ni se añadió otro backend.

El inventario vivo expone 19 acciones habilitadas/deshabilitadas y contiene cero nombres duplicados. Todos los alias añadidos tienen handler real y confianza determinista de 0.98 o 0.99.

## Prueba viva por `/api/chat`

| Frase | Acción | Resultado verificado | Respuesta honesta |
|---|---|---|---|
| abre Chrome | `open_chrome` | `chrome.exe` observado | Chrome está en ejecución |
| abre Gmail | `open_gmail` | Chrome observado y despacho aceptado | no confirma la pestaña |
| entra a Google Calendar | `open_calendar` | Chrome observado y despacho aceptado | no confirma la pestaña |
| abre la interfaz de Aester | `open_aester_interface` | Chrome observado y despacho aceptado | no confirma la pestaña |
| dime la hora | `get_local_time` | reloj local leído | 21:13:03, America/Santiago |
| cuál es el estado de n8n | `get_n8n_status` | `/healthz` HTTP 200 | n8n responde correctamente |
| sube el volumen | `adjust_volume` | tecla multimedia aceptada | no afirma conocer el nivel final |
| baja el volumen | `adjust_volume` | tecla multimedia aceptada | no afirma conocer el nivel final |
| abre YouTube | `open_youtube_search` | despacho al navegador aceptado | no confirma la pestaña |
| qué clima hay en Santiago | `weather_request` | respuesta real de n8n | 11.8 °C, sensación 9.4 °C, humedad 66% |

Spotify ya se había probado una vez en la fase anterior: `Spotify.exe` fue observado y la respuesta se limitó a ese efecto verificable.

## Validación automatizada

- `node server/aester/tests/canonical_actions.test.js`: OK.
- `node server/aester/tests/outcome_verifier.test.js`: OK.
- `node server/aester/tests/safe_actions.test.js`: OK.
- `node server/aester/tests/input_normalizer.test.js`: 3/3.
- Alias obligatorios clasificados: 8/8.
- Acciones obligatorias presentes en el inventario: 9/9.
- Nombres de acción duplicados: 0.

## Límites declarados

- Para pestañas del navegador se verifica proceso y despacho, no contenido visual.
- El control de volumen usa una tecla multimedia de Windows; el sistema actual no expone lectura del nivel final, por lo que Aester no afirma cuánto cambió.
- La consulta meteorológica usó el flujo n8n existente. No se modificaron flujos, credenciales, Telegram ni Cloudflare.
