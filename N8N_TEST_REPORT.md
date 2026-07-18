# Informe de pruebas n8n

Fecha: 2026-07-11. Endpoint probado: `http://localhost:5678/webhook/aester-action`.

| Prueba | Entrada resumida | HTTP esperado | HTTP obtenido | Resultado funcional | Efecto observado | Tiempo | Estado |
|---|---|---:|---:|---|---|---:|---|
| cuerpo vacío | `{}` | 400 | 400 | BAD_REQUEST | ninguno | 451 ms | PASS |
| acción ausente | `parameters:{}` | 400 | 400 | mensaje correcto | ninguno | 117 ms | PASS |
| parameters string | `parameters:"invalid"` | 400 | 400 | rechazo antes del handler | ninguno | 106 ms | PASS |
| desconocida | `codex_unknown_probe` | 404 | 404 | UNKNOWN_ACTION | ninguno | 93 ms | PASS |
| request ID | `codex-weather-v6` | conservar | conservado | mismo ID | ninguno | incluido | PASS |
| clima | Santiago, Chile | 200 | 200 | datos Open-Meteo reales | lectura externa | 4055 ms | PASS |
| YouTube dry-run | consulta completa | 200 | 200 | query y URL preservadas | `opened:false` | 185 ms | PASS |
| Spotify dry-run | Florence and the Machine | 200 | 200 | query, URI y fallback preservados | `opened:false` | 139 ms | PASS |
| confirmación move_item | confirmed false | 409 | 409 | preview fiel | cero cambios | 133 ms | PASS |
| movimiento simulado | rutas `a` → `b` | 200 | 200 | rutas preservadas | cero cambios | 122 ms | PASS |
| backend apagado | acción local | 502 | 502 | LOCAL_BACKEND_UNAVAILABLE | cero efectos | 322 ms | PASS |
| n8n apagado | cliente Aester confirmado con secreto temporal solo de proceso | offline | offline | error claro | retorno en 251 ms | 251 ms | PASS |
| Word real | archivo de prueba | 200 | 200 | DOCX de 8594 bytes | creado, verificado y eliminado | <1 s | PASS |
| idempotencia carpeta | mismo request ID dos veces | replay | replay | `idempotent_replay:true` | carpeta creada una vez y eliminada | <1 s | PASS |
| YouTube real idempotente | mismo request ID dos veces | una apertura | replay | consulta correcta | una apertura; segunda respuesta cacheada | <1 s | PASS |
| Telegram privado | mensaje marcado como prueba | 200 | 200 | `message_id:183` | un mensaje al chat privado configurado | 1349 ms | PASS |
| Gmail borrador | borrador, no envío | 200 o bloqueo claro | 503 | OAuth client eliminado | no se creó ni envió nada | 1820 ms | BLOCKED |
| Google Docs | documento de prueba | 200 o bloqueo claro | 503 | refresh grant inválido/revocado | no se creó documento | 1103 ms | BLOCKED |
| Calendar create/delete | evento sin asistentes | crear y eliminar | 503 | refresh grant inválido/revocado | no se creó evento; nada que eliminar | 983 ms | BLOCKED |
| Calendar list | solo lectura | 200 o bloqueo claro | ejecución EAUTH | credencial requiere reautorización | ninguno | 1054 ms | BLOCKED |
| suite existente | 19 tests | todos | 14 pass / 5 fail | acciones seguras y n8n pasan | 5 fallos de tono/routing ajenos | 14.4 s | PARTIAL |
| build Vite | `npm run build` | 0 | 0 | 50 módulos | artefacto generado | 4.4 s | PASS |

Los cinco tests existentes que fallan son `affectionate_natural_tone`, `conversation_continuity`, `conversation_curiosity`, `conversation_identity` y `deep_friendship_tone`. Sus aserciones corresponden a variación de tono, identidad y routing conversacional; no tocan n8n ni los archivos modificados y no se corrigieron por la restricción de no modificar prompts/Ollama/UI.

Pendiente de configuración: definir un `N8N_WEBHOOK_SECRET` compartido. Sin él, la capa de seguridad del cliente bloquea `callN8nAction` antes de la red. La prueba offline usó un valor efímero solo en el proceso de prueba; no se escribió ni registró ningún secreto.

## Cuerpos JSON críticos

### weather_request

```json
{"http_status":200,"request_id":"codex-weather-v6","success":true,"action":"weather_request","message":"Clima obtenido","data":{"location":{"name":"Santiago de Chile","country":"Chile","latitude":-33.45694,"longitude":-70.64827},"weather":{"latitude":-33.427067,"longitude":-70.64276,"generationtime_ms":0.16117095947265625,"utc_offset_seconds":-14400,"timezone":"America/Santiago","timezone_abbreviation":"GMT-4","elevation":549,"current_units":{"time":"iso8601","interval":"seconds","temperature_2m":"°C","relative_humidity_2m":"%","apparent_temperature":"°C","is_day":"","precipitation":"mm","weather_code":"wmo code","cloud_cover":"%","wind_speed_10m":"km/h"},"current":{"time":"2026-07-11T17:00","interval":900,"temperature_2m":19.4,"relative_humidity_2m":35,"apparent_temperature":17.7,"is_day":1,"precipitation":0,"weather_code":0,"cloud_cover":11,"wind_speed_10m":0.9}}},"error":null,"execution_time_ms":3449}
```

### YouTube dry-run

```json
{"http_status":200,"request_id":"codex-youtube-v3","success":true,"action":"open_youtube_search","message":"Busqueda de YouTube preparada.","data":{"ok":true,"state":"dry_run","target":"https://www.youtube.com/results?search_query=musica%20para%20estudiar%20y%20concentrarse","opened":false,"success":true,"action":"open_youtube_search","action_type":"music_control","platform":"youtube","query":"musica para estudiar y concentrarse","opened_url_or_uri":"https://www.youtube.com/results?search_query=musica%20para%20estudiar%20y%20concentrarse","message":"Busqueda de YouTube preparada."},"error":null,"execution_time_ms":69}
```

### Spotify dry-run

```json
{"http_status":200,"request_id":"codex-spotify-v3","success":true,"action":"open_spotify_search","message":"Busqueda de Spotify preparada.","data":{"ok":true,"success":true,"state":"dry_run","action":"open_spotify_search","action_type":"music_control","platform":"spotify","query":"Florence and the Machine","opened_url_or_uri":"spotify:search:Florence%20and%20the%20Machine","fallback_target":"https://open.spotify.com/search/Florence%20and%20the%20Machine","target":"spotify:search:Florence%20and%20the%20Machine","opened":false,"message":"Busqueda de Spotify preparada."},"error":null,"execution_time_ms":50}
```

### unknown action

```json
{"http_status":404,"request_id":"codex-unknown-v2","success":false,"action":"not_registered","message":"La accion no existe en el registro de herramientas de Aester","data":{},"error":{"code":"UNKNOWN_ACTION","details":"La accion no existe en el registro de herramientas de Aester"},"execution_time_ms":0}
```

### confirmation required

```json
{"http_status":409,"request_id":"codex-move-confirm-v3","success":false,"action":"move_item","message":"Confirma si quieres mover ese elemento dentro de las carpetas seguras.","data":{"ok":false,"success":false,"state":"confirmation_required","action":"move_item","requires_confirmation":true,"message":"Confirma si quieres mover ese elemento dentro de las carpetas seguras.","preview":{"action":"move_item","source":"a","destination":"b","dry_run_available":true,"parameters":{"source":"a","destination":"b"}}},"error":{"code":"CONFIRMATION_REQUIRED","details":"Confirma si quieres mover ese elemento dentro de las carpetas seguras."},"execution_time_ms":45}
```

### backend offline

```json
{"http_status":502,"request_id":"codex-backend-offline","success":false,"action":"open_youtube_search","message":"El ejecutor local de Aester no esta disponible","data":{},"error":{"code":"LOCAL_BACKEND_UNAVAILABLE","details":"No fue posible conectar con localhost:9999"},"execution_time_ms":322}
```

### Google OAuth bloqueado

```json
{"http_status":503,"request_id":"codex-gmail-blocked-final","success":false,"action":"gmail_draft","message":"La integracion de Google no esta disponible","data":{},"error":{"code":"INTEGRATION_NOT_CONFIGURED","details":"La credencial o el workflow no devolvieron un identificador verificable"},"execution_time_ms":1440}
```
