# Aester: confirmaciones, Gmail, clima, Spotify y YouTube

Fecha de cierre: 2026-07-15 (America/Santiago)

Ruta oficial trabajada: `D:\Aester\Aester_Activo`

## Causa raiz

La orden inicial de Gmail si se clasificaba como `gmail_draft`, pero la solicitud pendiente no se conservaba de forma atomica con la identidad del canal. La respuesta pedia confirmacion y terminaba el turno; cuando llegaba un `Confirmo` aislado, el backend ya no tenia una accion exacta que recuperar. Esa palabra no coincidia con el patron heredado que esperaba una frase Gmail completa, por lo que terminaba en el modelo local. El modelo agotaba su timeout y la capa generica presentaba el mensaje falso de motor local lento.

En la reproduccion inicial:

- el backend mantuvo el PID, pero demoro aproximadamente 41 segundos;
- n8n no registro ninguna llamada nueva;
- el Google Bridge tampoco recibio una operacion;
- Gmail no recibio una solicitud de borrador;
- la accion quedaba solamente representada en la respuesta del primer turno, no en un estado recuperable.

La correccion crea un almacen atomico y acotado por TTL, asociado a `source + session_id/chat_id + user_id + turn_id`, con estados `PENDING_CONFIRMATION`, `CONFIRMED`, `EXECUTING`, `COMPLETED`, `REJECTED`, `EXPIRED` y `FAILED`. Un `Confirmo` recupera la ruta canonica guardada y la ejecuta sin reconstruir la orden con el LLM. Cancelacion, expiracion, ambiguedad, confirmacion sin pendiente y duplicados tienen respuestas deterministas.

Los errores de herramientas quedaron separados de Ollama: `N8N_TIMEOUT`, `N8N_UNAVAILABLE`, `AUTH_REQUIRED`, `ACTION_NOT_FOUND`, `INVALID_PARAMETERS`, `DUPLICATE_ACTION` y `PROVIDER_ERROR`. Gmail HTTP 200 sin `draftId` ahora se considera fallo verificable.

## Implementacion

### Confirmaciones y Gmail

- `server/aester/actions/confirmation_guard.js`: traza JSONL segura, redaccion de datos sensibles y almacen atomico de pendientes.
- `server/aester/core.js`: intercepta confirmar/cancelar antes de Orion, FAST, SMART o LLM; guarda la ruta exacta; valida parametros; ejecuta la accion guardada una sola vez.
- `server/routes/chat.js`: propaga identidad de UI y Telegram.
- `server/aester/n8n-client.js`: taxonomia de errores y verificacion obligatoria de `data.draftId`.
- `server/aester/tools.js`: mensajes derivados del resultado real, sin fallback falso al motor local.
- `server/aester/actions/action-registry.js`: parametros requeridos y metadata canonica.

### Clima

La unica accion sigue siendo `weather_request`. El workflow publicado consulta geocodificacion y pronostico real de Open-Meteo. Soporta:

- `weather_mode=status|current|forecast`;
- hoy, manana y hasta siete dias;
- condicion WMO, temperatura, sensacion, maxima/minima, humedad, precipitacion, probabilidad, viento y fuente;
- ciudad inexistente, proveedor caido, timeout y respuesta invalida sin inventar datos.

### Spotify

Acciones canonicas unicas:

- `spotify.status`;
- `spotify.open`;
- `spotify.search`.

La apertura usa `spotify:` cuando Desktop esta disponible y Spotify Web como fallback. La busqueda usa una URI/URL real. Peticiones de reproducir se degradan honestamente a busqueda y mantienen `auto_played=false`. Pausa, reanudacion, siguiente, anterior, dispositivo, estado de reproduccion y volumen responden `AUTH_REQUIRED`; no se afirma que la musica este sonando.

Estado real: parcial. Apertura y busqueda son funcionales; control de reproduccion no esta configurado.

Para una fase futura de reproduccion, Spotify exige OAuth. La lectura de estado/dispositivos usa `user-read-playback-state`; el control usa `user-modify-playback-state`. El redirect debe coincidir exactamente y, en local, Spotify exige un literal loopback como `http://127.0.0.1:PUERTO/callback`, no `localhost`. Referencias oficiales: [scopes de Player](https://developer.spotify.com/documentation/web-api/reference/get-information-about-the-users-current-playback), [control de reproduccion](https://developer.spotify.com/documentation/web-api/reference/pause-a-users-playback), [redirect URIs](https://developer.spotify.com/documentation/web-api/concepts/redirect_uri).

### YouTube

Acciones canonicas unicas:

- `youtube.status`;
- `youtube.open`;
- `youtube.search`;
- `youtube.open_result`.

El modo actual es basico por URL, sin API ni OAuth. Apertura y busqueda despachan URLs reales al navegador. La ultima busqueda se conserva diez minutos por canal/sesion/usuario. `youtube.open_result` solo resuelve un video desde ese contexto; sin contexto devuelve HTTP 409. No se implementaron subidas, borrados, comentarios ni cambios de cuenta.

### Registro central

`ACTION_REGISTRY` en `server/aester/actions/action-registry.js` es la fuente unica de metadata para Gmail, clima, Spotify y YouTube: nombre canonico, alias, categoria, parametros, requeridos, handler, workflow, ejecucion local/n8n, credencial, riesgo, confirmacion, dry-run, estado, ultima prueba, error y capacidad real.

Los identificadores antiguos (`open_spotify_search`, `play_spotify_search_safe`, `open_youtube_search`, `play_youtube_search_safe`) se aceptan solo como alias de compatibilidad. No crean definiciones duplicadas. El decisor rapido, el chat, el gateway y la allowlist n8n usan los nombres canonicos.

## Resultados observables

### Gmail local

- Asunto: `Aester confirm E2E 20260715 1745 71274c90`.
- `Confirmo` creo el borrador en 4633 ms.
- Draft/message ID: `19f67bd7ba96f8b6`.
- Busqueda `in:drafts`: 1.
- Busqueda `in:sent`: 0.
- Confirmacion duplicada: `DUPLICATE_ACTION`, sin segunda llamada n8n.
- Confirmacion desde otra sesion: `ACTION_NOT_FOUND`.
- Cancelacion: estado `REJECTED`, sin borrador ni llamada n8n.

### Gmail y Telegram

- Asunto: `Aester Telegram E2E 20260715 1823`.
- Solicitud y `Confirmo` aceptados por `/webhook/telegram` con HTTP 200.
- Draft ID: `19f67dedae98a8c1`.
- Drafts: 1.
- Sent: 0.
- Se probaron tambien clima, pronostico, Spotify y YouTube desde el mismo gateway.
- Estadisticas posteriores: `telegramAccepted=6`, `downstreamErrors=0`, `rateLimited=0`.

### Clima real

- Santiago actual: 14.1 C, sensacion 12.3 C, humedad 52 %, precipitacion 0 mm y viento 2.8 km/h; fuente Open-Meteo.
- Manana: lluvia, maxima 12.2 C, minima 8.9 C, probabilidad 100 %, acumulado 28.3 mm.
- Tres dias: tres fechas reales devueltas por Open-Meteo.
- Ciudad inexistente: `INVALID_PARAMETERS`, sin dato fabricado.
- PID backend 18048 y PID n8n 29344 permanecieron estables durante la serie de clima (antes de los reinicios deliberados posteriores).

### Spotify y YouTube

- Spotify Desktop fue detectado y abierto mediante `spotify:`; el proceso fue observado.
- Busqueda Mon Laferte: `spotify:search:Mon%20Laferte`, efecto observado.
- Pausa sin OAuth: `AUTH_REQUIRED`, sin afirmar pausa ni reproduccion.
- YouTube status: proveedor disponible en modo URL.
- Apertura: `https://www.youtube.com/` despachada al navegador.
- Busqueda: `https://www.youtube.com/results?search_query=periodismo%20de%20datos`.
- Primer resultado resuelto desde la sesion: `https://www.youtube.com/watch?v=jp2KvgmBTt8`.
- Repetir el mismo `turn_id` no genero una segunda entrada de accion.

### Fallos controlados

- n8n detenido de forma deliberada: clima devolvio `N8N_UNAVAILABLE` en 423 ms; backend PID 31664 permanecio estable; no aparecio un mensaje de motor local lento.
- n8n fue levantado nuevamente y termino sano en PID 32264.
- Proveedor meteorologico caido se simulo en test: `PROVIDER_ERROR` y mensaje especifico del proveedor.
- Navegador ausente, busqueda vacia, contexto YouTube ausente, conflicto de idempotencia y OAuth Spotify ausente estan cubiertos por pruebas.

## Estado final

| Servicio | Accion | Estado inicial | Cambio | Prueba real | Resultado | Credencial | Pendiente |
|---|---|---|---|---|---|---|---|
| Gmail | Crear borrador confirmado | Roto despues de `Confirmo` | Pending atomico + ejecucion sin LLM + `draftId` obligatorio | Local y Telegram | Funcional; dos borradores verificados; cero enviados | Google OAuth activa | Ninguno |
| Clima | Actual/pronostico | Solo actual, sin daily completo | Open-Meteo current+daily, modos y errores | Actual, manana, 3 dias, ciudad invalida | Funcional | Ninguna | Ninguno |
| Spotify | Status/open/search | Acciones fragmentadas; play podia parecer reproduccion | Registro canonico, URI/Web, resultado honesto | App abierta y busqueda real | Parcial funcional | Ninguna para open/search | OAuth + dispositivo solo si se desea playback |
| YouTube | Status/open/search/open_result | URL basica sin contexto de resultado | Contexto por sesion y resolucion real | Apertura, busqueda y primer resultado | Funcional basico | Ninguna | API opcional para metadata/cuenta |

## Servicios y superficies

Estado del cierre:

- frontend `127.0.0.1:8001`: escuchando;
- backend `127.0.0.1:9999`: PID 31664;
- n8n `127.0.0.1:5678`: PID 32264, health `ok`;
- Ollama `127.0.0.1:11434`: PID 20428;
- Secure Gateway `127.0.0.1:8787`: PID 29852;
- Cloudflare: tunnel QUIC activo hacia el gateway;
- Telegram: webhook actual `/webhook/telegram`, cero pendientes y sin ultimo error.

Por Cloudflare, `/`, `/rest/workflows`, `/api/v1/workflows` y `/webhook/aester-action` devuelven 404. `/webhook/telegram` sin secret devuelve 401. n8n no queda expuesto. La importacion/publicacion uso el CLI oficial de n8n y se reinicio el proceso despues de publicar, segun la [documentacion oficial del CLI de n8n](https://docs.n8n.io/hosting/cli-commands/).

## Pruebas

- 22/22 tests versionados: aprobados en 7.93 s.
- Incluyen confirmacion, cancelacion, expiracion, ambiguedad, idempotencia, trazas redaccionadas, Gmail, Google reversible, clima, media, registro central, decision rapida, verificacion de efecto, gateway positivo/negativo, SSRF, rate limit y Orion.
- E2E local: Gmail, clima, Spotify, YouTube, n8n caido y backend estable.
- E2E Telegram real: Gmail confirmado, clima, pronostico, Spotify y YouTube.
- UI: la ruta real `source=web` se probo por `/api/chat`; la automatizacion visual del navegador integrado no pudo reclamar una pestana por desincronizacion de sesion del navegador. La aplicacion siguio sirviendo en 8001 y el backend web paso todos los E2E.
- Presence/hotword/STT fisico no se ejecuto ni se modifico en esta tarea porque habia trabajo paralelo de voz.

## Git

Rama al cierre: `fase-4-inteligencia-especializada`.

La rama cambio automaticamente mientras se trabajaba (`codex/aester-n8n-tool-routing` -> `fase-1-estabilizacion` -> `fase-2-memoria` -> `fase-3-cerebro-ejecutivo` -> `fase-4-inteligencia-especializada`) por commits paralelos. Todos los commits de esta tarea quedaron como ancestros; no se hizo reset, clean, checkout destructivo ni staging de voz/Presence.

Commits de esta tarea:

- `d96cc2b` Instrumentar trazas seguras de confirmacion.
- `029b1bc` Implementar almacenamiento atomico de acciones pendientes.
- `0fcbd50` Ejecutar confirmaciones pendientes sin LLM.
- `7773dda` Propagar identidad de confirmacion en chat local.
- `9cd9442` Distinguir errores n8n y validar draftId.
- `44b4448` Validar parametros antes de confirmar Gmail.
- `17905fb` Agregar pronostico meteorologico real.
- `e79a018` Unificar acciones reales de Spotify y YouTube.
- `78326b6` Propagar contexto e idempotencia a acciones multimedia.
- `5476878` Aceptar nombres canonicos multimedia en gateway.
- `fee8189` Cubrir caida controlada del proveedor de clima.
- `0b93511` Usar nombres multimedia canonicos en decision rapida.
- `076c935` Actualizar verificacion a nombres multimedia canonicos.

## Respaldos fisicos

Todos estan fuera del arbol Git en `C:\Users\salaz\.aester-secure-backups`:

- `confirmation_instrumentation_20260715_172709`;
- `pending_actions_20260715_172907`;
- `pending_actions_postpatch_20260715_173625`;
- `tool_errors_gmail_20260715_173950`;
- `gmail_validation_20260715_174127`;
- `gmail_test_update_20260715_174229`;
- `weather_20260715_174738`;
- `weather_test_update_20260715_1758`;
- `weather_n8n_runtime_20260715_175500`;
- `media_registry_20260715_1810`;
- `gateway_canonical_dots_20260715_1820`;
- `fast_media_canonical_20260715_1830`;
- `media_n8n_runtime_20260715_1835`.

El ultimo export publicado confirma workflow activo, daily meteorologico, acciones canonicas Spotify/YouTube y alias heredados.

## Pendientes manuales reales

1. Solo si se quiere control de reproduccion Spotify: crear/usar una app Spotify, registrar un redirect loopback exacto, autorizar `user-read-playback-state` y `user-modify-playback-state`, y disponer de un dispositivo activo. No guardar el client secret en Git. Algunas acciones Player requieren Spotify Premium.
2. Repetir visualmente una orden en la caja de chat si se desea confirmar la pintura final de la UI; la ruta web y el backend ya estan validados.
3. Probar Presence fisico solo cuando el trabajo paralelo de voz quede cerrado y el arbol correspondiente este estable.

## Guia manual de cinco minutos

1. En Aester escribe: `Prepara un borrador para mi propia cuenta con asunto Prueba Aester y mensaje: hola. No enviar.`
2. Responde `Confirmo`.
3. En Gmail verifica que exista en Drafts y que no aparezca en Sent.
4. Repite la solicitud con otro asunto y responde `Cancela`; verifica que no se cree.
5. Escribe `Aester, abre Spotify.`
6. Escribe `Busca canciones de Mon Laferte en Spotify.`; Aester debe hablar de busqueda, no de reproduccion.
7. Escribe `Aester, abre YouTube.`
8. Escribe `Busca un video sobre periodismo de datos.` y luego `Abre el primer resultado.` en la misma sesion.
9. Escribe `Dime el clima en Santiago.` y `Como estara manana?`; debe nombrar Open-Meteo.
10. Confirma que `http://127.0.0.1:8001`, backend 9999, n8n 5678 y gateway 8787 siguen respondiendo.
