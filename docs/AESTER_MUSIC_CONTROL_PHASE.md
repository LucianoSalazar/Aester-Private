# Aester Music Control Phase

Fecha: 2026-06-25

## Objetivo

Agregar control musical seguro para Spotify y YouTube sin usar clicks ciegos, mouse automatico, credenciales, OAuth ni automatizacion fragil.

## Spotify

Acciones disponibles:

- `open_spotify_search`
- `play_spotify_search_safe`

Comportamiento:

- Intenta abrir `spotify:search:<query>`.
- Si el URI nativo falla, usa `https://open.spotify.com/search/<query>`.
- `play_spotify_search_safe` no promete autoplay. Deja Spotify listo con la busqueda.

Mensaje esperado:

`No pude reproducir automaticamente, pero deje Spotify listo con esa busqueda.`

## YouTube

Acciones disponibles:

- `open_youtube_search`
- `play_youtube_search_safe`

Comportamiento:

- Abre `https://www.youtube.com/results?search_query=<query>`.
- No abre el primer resultado automaticamente porque eso exigiria scraping o clicks fragiles.
- `play_youtube_search_safe` deja YouTube listo para que el usuario pulse play.

## Chat natural

Ejemplos soportados:

- `pon De musica ligera en Spotify`
- `abre Spotify y busca De musica ligera`
- `pon musica para estudiar en YouTube`
- `abre YouTube y busca musica relajante`

Si el usuario no indica plataforma:

- `pon musica para estudiar`

Aester responde preguntando:

`Prefieres Spotify o YouTube para buscar "musica para estudiar"?`

## Logs

`server/aester/logs/action_history.json` registra:

- `action`
- `action_type`
- `platform`
- `query`
- `result`
- `fallback_used`
- `opened_url_or_uri`
- `ts`

No se registran credenciales ni tokens.

## Por que no hay clicks ciegos

Spotify y YouTube cambian UI, sesion, permisos, anuncios y estado de login. Hacer clicks por coordenadas o automatizar el primer resultado seria fragil y podria mover el mouse del usuario. Esta fase prioriza seguridad y honestidad: Aester abre la busqueda correcta y no afirma que reprodujo si solo dejo listo el resultado.

## Pruebas realizadas

- `/api/actions/status`: OK, incluye `play_spotify_search_safe` y `play_youtube_search_safe`.
- `open_spotify_search`: OK.
- `open_youtube_search`: OK.
- `play_spotify_search_safe`: OK, `auto_played=false`.
- `play_youtube_search_safe`: OK, `auto_played=false`.
- `/api/chat` con Spotify: OK.
- `/api/chat` con YouTube: OK.
- `/api/chat` sin plataforma: pregunta plataforma.
- `/api/chat` con `hola`: sigue usando respuesta local rapida.
- `/api/voice/status`: Safe Final Mode OK.
- `npm run build`: OK.

## Rollback

Checkpoint:

`C:\Users\salaz\OneDrive\Desktop\Aester-checkpoints\Aester-Music-Control-Phase-20260625-191051.zip`

No se hizo rollback total durante esta fase.
