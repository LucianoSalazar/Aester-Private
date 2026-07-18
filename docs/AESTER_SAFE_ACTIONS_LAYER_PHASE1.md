# Aester Safe Actions Layer Phase 1

Fecha: 2026-06-24

## Objetivo

Agregar una capa local de acciones seguras sin tocar `/api/chat`, sin usar comandos libres de LLM y sin permitir acciones destructivas.

## Endpoint

Ruta nueva:

```http
POST /api/actions
```

Estado:

```http
GET /api/actions/status
```

## Acciones disponibles

- `open_spotify_search`
- `open_youtube_search`
- `create_word_document`
- `open_word_document`
- `create_folder`
- `list_folder_preview`
- `move_item`
- `send_to_trash` desactivada hasta integrar reciclaje seguro

## Carpetas permitidas

- `%USERPROFILE%\Documents\Aester`
- `%USERPROFILE%\Desktop\Aester-Output`
- `%USERPROFILE%\OneDrive\Desktop\Aester-Output`
- `%USERPROFILE%\Downloads`

## Rutas bloqueadas

- `C:\Windows`
- `C:\Windows\System32`
- `C:\Program Files`
- `C:\Program Files (x86)`
- `%USERPROFILE%\AppData`
- carpeta raiz del proyecto actual
- rutas con `..`

## Confirmaciones

Requieren confirmacion:

- `move_item` cuando no esta en `dry_run`
- `send_to_trash`

`send_to_trash` queda desactivado porque no se agrego una dependencia de papelera segura. No se implemento borrado permanente.

## Archivos agregados

- `server/aester/actions/file_guard.js`
- `server/aester/actions/confirmation_guard.js`
- `server/aester/actions/app_launcher.js`
- `server/aester/actions/word_creator.js`
- `server/aester/actions/folder_actions.js`
- `server/aester/actions/trash_actions.js`
- `server/aester/actions/tool_registry.js`
- `server/aester/actions/action_router.js`
- `server/aester/logs/action_logger.js`
- `server/aester/logs/action_history.json`
- `server/aester/personality/personality_layer.js`
- `server/routes/actions.js`
- `server/aester/tests/safe_actions.test.js`

## Pruebas

Comando:

```powershell
node .\server\aester\tests\safe_actions.test.js
```

Resultado esperado:

```text
safe actions tests ok
```

## Ejemplos

Dry-run de YouTube:

```powershell
Invoke-RestMethod -Method Post -Uri http://localhost:9999/api/actions -ContentType 'application/json' -Body '{"action":"open_youtube_search","query":"musica para estudiar","dry_run":true}'
```

Crear Word:

```powershell
Invoke-RestMethod -Method Post -Uri http://localhost:9999/api/actions -ContentType 'application/json' -Body '{"action":"create_word_document","title":"Nota Aester","body":"Contenido inicial"}'
```

Simular movimiento:

```powershell
Invoke-RestMethod -Method Post -Uri http://localhost:9999/api/actions -ContentType 'application/json' -Body '{"action":"move_item","source":"a.txt","destination":"b.txt","dry_run":true}'
```

## Actualizacion 2026-06-25

Se completo la fase de aplicaciones/acciones despues de estabilizar el flicker visual.

### Cambios

- `/api/actions` ahora acepta el formato `{ "action": "...", "params": { ... } }`.
- Las respuestas incluyen `success` ademas de `ok`, manteniendo compatibilidad.
- `open_youtube_search` abre `https://www.youtube.com/results?search_query=<query>`.
- `open_spotify_search` intenta `spotify:search:<query>` y tiene fallback web a `https://open.spotify.com/search/<query>` si falla el URI nativo.
- `create_word_document` acepta `title`, `content` y `filename`; no sobrescribe documentos existentes.
- `create_folder` acepta `path` y crea la carpeta real dentro de rutas permitidas.
- Se agregaron aliases seguros:
  - `move_file_dry_run`
  - `move_file_confirmed`

### Herramientas actuales

- `open_spotify_search`: activa, sin confirmacion.
- `open_youtube_search`: activa, sin confirmacion.
- `play_spotify_search_safe`: activa, sin confirmacion; deja Spotify listo sin prometer autoplay.
- `play_youtube_search_safe`: activa, sin confirmacion; deja YouTube listo sin clicks ciegos.
- `create_word_document`: activa, sin confirmacion, solo en `Documents\Aester`.
- `open_word_document`: activa, solo `.docx` en rutas seguras.
- `create_folder`: activa, solo rutas permitidas.
- `list_folder_preview`: activa, no modifica nada.
- `move_item`: activa, requiere confirmacion salvo `dry_run`.
- `move_file_dry_run`: activa, no mueve nada.
- `move_file_confirmed`: activa, requiere confirmacion explicita.
- `send_to_trash`: desactivada.

### Ejemplos nuevos

```powershell
Invoke-RestMethod -Method Post -Uri http://localhost:9999/api/actions -ContentType 'application/json' -Body '{"action":"open_youtube_search","params":{"query":"De musica ligera Soda Stereo"}}'
Invoke-RestMethod -Method Post -Uri http://localhost:9999/api/actions -ContentType 'application/json' -Body '{"action":"open_spotify_search","params":{"query":"De musica ligera Soda Stereo"}}'
Invoke-RestMethod -Method Post -Uri http://localhost:9999/api/actions -ContentType 'application/json' -Body '{"action":"create_word_document","params":{"title":"Prueba Aester","content":"Este documento fue creado por Aester.","filename":"prueba_aester"}}'
Invoke-RestMethod -Method Post -Uri http://localhost:9999/api/actions -ContentType 'application/json' -Body '{"action":"create_folder","params":{"path":"%USERPROFILE%\\Documents\\Aester\\Prueba"}}'
Invoke-RestMethod -Method Post -Uri http://localhost:9999/api/actions -ContentType 'application/json' -Body '{"action":"move_file_dry_run","params":{"source":"%USERPROFILE%\\Documents\\Aester\\a.txt","destination":"%USERPROFILE%\\Documents\\Aester\\b.txt"}}'
```

### Pruebas 2026-06-25

- `node .\server\aester\tests\safe_actions.test.js`: OK.
- `/api/actions/status`: OK, reporta 10 herramientas, 9 activas y papelera desactivada.
- YouTube directo: OK.
- Spotify directo: OK.
- Word directo: OK, creado en `C:\Users\salaz\Documents\Aester\prueba_aester.docx`.
- Carpeta directa: OK, creada en `C:\Users\salaz\Documents\Aester\Prueba`.
- `move_file_dry_run`: OK, no movio el archivo.

### Pendiente deliberado

`append_to_word_document` no se implemento porque una escritura segura sobre `.docx` existente requeriria preservar formato. Reescribir el documento como texto plano no se considera suficientemente seguro para esta fase.

## Actualizacion Music Control 2026-06-25

Se agregaron acciones musicales seguras:

- `play_spotify_search_safe`
- `play_youtube_search_safe`

Estas acciones abren la busqueda musical correcta y devuelven `auto_played=false`. No usan OAuth, tokens, scraping ni clicks de pantalla. El historial de acciones registra `action_type`, `platform`, `query`, `result`, `fallback_used` y `opened_url_or_uri`.
