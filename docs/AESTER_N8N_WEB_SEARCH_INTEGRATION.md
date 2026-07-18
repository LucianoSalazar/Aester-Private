# AESTER + N8N WEB SEARCH INTEGRATION

## Objetivo

Aester usa el workflow local publicado en n8n para buscar informacion actual cuando el mensaje de Luciano necesita Internet. La respuesta final sigue saliendo por la personalidad normal de Aester: cercana, clara y con criterio periodistico cuando corresponde.

## Webhook local

- Provider: n8n + Tavily
- URL local: `http://localhost:5678/webhook/aester`
- Metodo configurado: `POST`
- Configuracion: `data/aester/config/tools.json`

Body enviado:

```json
{
  "busqueda": "<mensaje del usuario>",
  "query": "<mensaje del usuario>",
  "source": "aester",
  "user": "Luciano"
}
```

`query` se envia ademas de `busqueda` para tolerar workflows n8n/Tavily que hayan mapeado el campo comun `query`. El brief original mencionaba `PUT`, pero la validacion contra el workflow local respondio: `This webhook is not registered for PUT requests. Did you mean to make a POST request?`. Por eso la configuracion actual queda en `POST`. El cliente tambien reintenta automaticamente `POST` o `PUT` cuando n8n devuelve una pista clara de metodo. No hay claves ni secretos hardcodeados en el cliente.

## Cuando Aester usa web

Aester activa Web Search ante senales de actualidad, verificacion o busqueda:

- `busca`, `buscame`, `investiga`, `averigua`
- `noticias`, `ultimas`, `reciente`, `actual`, `actualizada`
- `hoy`, `ayer`, `esta semana`, `ahora`
- `2026`
- `que paso`, `que esta pasando`
- `fuentes`, `verifica`, `comprueba`, `datos recientes`, `precio actual`

Ejemplos:

- `Busca noticias importantes de Chile hoy.`
- `Buscame informacion actual sobre inteligencia artificial en Chile.`
- `Investiga la Ley Nain-Retamal.`
- `Verifica si hay noticias recientes sobre trasplantes en Chile.`

## Cuando Aester no usa web

No se activa para:

- saludos y respuestas rapidas;
- preguntas personales o de memoria, como `sabes quien soy?`;
- relacion/identidad, como `eres mi amigo?`;
- comandos existentes de Spotify, YouTube, Word, archivos o carpetas;
- comandos estrictos como `responde solo con listo`;
- busquedas en memoria local.

## Uso de resultados

El cliente normaliza la respuesta de n8n/Tavily y limita el contexto a 5 resultados. Internamente se inyecta al prompt como:

```text
WEB_SEARCH_CONTEXT:
1. title: ...
   url: ...
   content: ...
   meta: source=...; score=...
```

El prompt indica que Aester debe usar solo resultados relevantes, no inventar datos, reconocer cuando las fuentes son debiles y citar enlaces cuando sea util.

## Manejo de errores

Si n8n esta apagado, demora demasiado, responde 404/500, Tavily falla o el JSON viene vacio/inesperado, `/api/chat` no crashea. Si n8n responde con resultados que no parecen relevantes para la busqueda, Aester los trata como informacion debil y no los inyecta al modelo. Ante falla de conexion responde con fallback calido:

```text
Mi rey, intente buscarlo en Internet, pero ahora mismo la conexion con n8n no respondio. Puedo responderte con lo que se, o lo intentamos de nuevo cuando n8n este activo.
```

Si n8n responde pero no trae resultados utiles, Aester dice que no encontro suficiente informacion y evita inventar.

## Estado

Endpoint opcional:

```http
GET /api/tools/web-search/status
```

Respuesta:

```json
{
  "enabled": true,
  "provider": "n8n+tavily",
  "urlConfigured": true,
  "method": "PUT",
  "maxResults": 5,
  "lastCheck": "2026-06-30T00:00:00.000Z",
  "ok": true
}
```

El `ok` prueba si el origen de n8n responde; no ejecuta una busqueda Tavily.

## Pruebas

Pruebas automaticas agregadas:

- `server/aester/tests/n8n_web_search.test.js`
- `server/aester/tests/web_search_routing.test.js`
- `server/aester/tests/chat_web_search_integration.test.js`

Regresion esperada:

- `npm run build`
- `node --check` en archivos JS modificados
- tests nuevos
- tests de memoria/conversacion
- tests de Safe Actions
- `python .\desktop_app\main.py --check`
- endpoints `/api/status`, `/api/chat`, `/api/llm-raw`, `/api/memory/status`, `/api/actions/status`, `/api/voice/status`, `/api/tools/web-search/status`

## Limitaciones

- El estado del endpoint no valida credenciales de Tavily porque eso ejecutaria una busqueda real.
- El metodo configurado es `POST` porque el workflow local activo rechazo `PUT` y sugirio `POST`.
- Durante la validacion, el workflow local devolvio resultados de IA para consultas no relacionadas como trasplantes en Chile. Aester no modifica el workflow n8n; por eso se agrego un filtro de relevancia para no usar resultados debiles como contexto.
- La integracion no agrega Telegram, Spotify API, Supabase ni Drive.

## Siguiente fase sugerida

Telegram puede ser el siguiente canal remoto, manteniendo el mismo criterio: acciones allowlist, sin secretos en codigo y con fallback local si n8n no responde.
