# Aester Actions Chat Integration

Fecha: 2026-06-25

## Objetivo

Conectar acciones locales seguras a `/api/chat` con deteccion minima y deterministica, sin convertir el chat en un agente libre.

## Acciones desde chat

El chat reconoce solo estos casos simples:

- "abre YouTube y busca De musica ligera" -> `open_youtube_search`
- "abre Spotify y busca De musica ligera" -> `open_spotify_search`
- "pon De musica ligera en Spotify" -> `play_spotify_search_safe`
- "pon musica para estudiar en YouTube" -> `play_youtube_search_safe`
- "crea un Word que diga: Este documento fue creado por Aester" -> `create_word_document`

Los movimientos de archivos no se ejecutan desde lenguaje natural. Siguen disponibles por `/api/actions` con dry-run y confirmacion.

Si el usuario pide musica sin plataforma, Aester pregunta si prefiere Spotify o YouTube. No adivina plataforma ni ejecuta autoplay.

## Seguridad

- No se usa el LLM para decidir acciones.
- No se aceptan comandos libres.
- YouTube y Spotify solo abren busquedas codificadas.
- Las acciones `play_*_safe` no hacen clicks ciegos ni mueven el mouse.
- Aester no promete reproduccion automatica si solo dejo una busqueda lista.
- Word solo escribe en `%USERPROFILE%\Documents\Aester`.
- Borrado permanente no existe.
- Papelera real sigue desactivada.

## Archivos modificados

- `server/aester/core.js`
- `server/aester/actions/chat_action_intent.js`
- `server/aester/actions/action_router.js`

## Pruebas

Probado por `/api/chat`:

- `abre YouTube y busca De musica ligera` -> OK, accion local.
- `abre Spotify y busca De musica ligera` -> OK, accion local.
- `pon De musica ligera en Spotify` -> OK, accion local segura, `auto_played=false`.
- `pon musica para estudiar` -> OK, pregunta plataforma.
- `crea un Word que diga: Este documento fue creado por Aester` -> OK, documento creado.
- `hola` -> sigue usando respuesta local rapida.
- `responde solo con listo` -> sigue usando respuesta local rapida.

## Limitaciones

`append_to_word_document` no se implemento en esta fase porque reescribir `.docx` existentes podria perder formato. La escritura segura cubierta ahora es creacion de documentos nuevos con contenido.
