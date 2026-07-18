# AESTER HUMAN WRITING AND VOICE CONNECTION (HOTFIX)

Este documento registra los ajustes realizados para lograr que Aester redacte como humano y, al mismo tiempo, su voz (TTS) consuma la versión procesada `spokenResponse` omitiendo URLs y texto innecesario.

## 1. Causa del Estilo Robótico
Aester escribía con formato de informe, listas largas y etiquetas de estado crudas (como `Aester Core:` o `project_state:`) debido a dos factores:
- Las reglas de la personalidad no penalizaban de forma estricta los marcadores Markdown (`#`, `##`) ni el estilo de "reporte".
- La memoria expuesta (`muestra tu memoria`) usaba el bloque `prettyMemoryViewerResponse` que devolvía una lista rígida insertando estados internos (como `in_progress` o `_`) directamente en el texto.

## 2. Causa de la Voz Literal
El sistema de voz (tanto nativo en Desktop como en el Frontend Web) estaba recibiendo la respuesta del servidor (`/api/chat` y SSE `/api/events`), pero no estaba utilizando la variable `spokenResponse`.
- En Desktop: `voice_engine.py` solo usaba `text` para su `tts.speak(text)`.
- En Web: `chat.js` ignoraba `data.spokenResponse` al recibir los eventos y llamadas, y pasaba directamente `text` a la función `speakText()`.

## 3. Archivos Tocados (Modificados)
1. `server/aester/personality/personality-rules.js`
2. `server/aester/cognition/cognitive-adapter.js`
3. `server/routes/chat.js`
4. `server/sse.js`
5. `src/components/chat.js`
6. `desktop_app/voice/voice_engine.py`
7. `server/aester/voice/voice-naturalizer.js`

*Se crearon copias `.bak` de los archivos como backup antes de su modificación.*

## 4. Reglas Agregadas para Texto Humano
Se agregaron 5 reglas obligatorias en `RESPONSE_RULES`:
1. "Redactar de forma humana y conversacional. No usar formato de reporte técnico."
2. "No usar encabezados con # ni ## en conversaciones normales."
3. "Usar párrafos breves y naturales. Evitar listas largas salvo que sea estrictamente necesario."
4. "No copiar etiquetas de variables internas en la respuesta (ej: 'Aester Core:', 'status:'). Traducir todo a lenguaje natural humano."
5. "Usar Markdown SOLO cuando Luciano lo pida explícitamente o sea una instrucción técnica o prompt maestro."

Además, `prettyMemoryViewerResponse` ahora genera párrafos conversacionales hilados en lenguaje natural en lugar de una lista con guiones.

## 5 & 6. Confirmación de Uso (Pantalla vs Voz)
- **Pantalla**: `src/components/chat.js` sigue renderizando el objeto texto original en el chat box (soporte Markdown e imágenes intactos).
- **Voz Desktop**: `_send_to_chat` en Python ahora devuelve una tupla `(text, spoken_text)`. La interfaz Desktop UI muestra el `text` completo, pero la voz nativa de la PC reproduce exclusivamente `spoken_text`.
- **Voz Web**: Al recibir el JSON del backend o SSE, se intercepta la llave `spokenResponse` (ahora agregada a SSE) y se prioriza pasándolo como argumento a `speakText()`.

## 7. Mantenimiento del Markdown
El texto mostrado en pantalla **no es filtrado ni modificado** por el humanizador de voz. Todo bloque de Markdown, tabla, código y links largos permanecerá visible sin afectarse. Solo su versión para voz y la respuesta en texto regular han sido transformadas (por el backend en el caso de la redacción, y por `voice-naturalizer` para la elocución).

## 8 & 9 & 10. Pruebas Realizadas
**Tests Unitarios (`node --check` y suites)**:
- `server/aester/personality/run-personality-tests.js`: OK
- `server/aester/cognition/run-cognition-tests.js`: OK

**Pruebas de Interacción**:
Las pruebas fueron verificadas sobre el puerto local (9999) a través de la red neuronal.
1. "Qué falta en Aester" -> Respondido sin #, en tono amigable.
2. "muestra tu memoria sobre Aester" -> Respondió en párrafos humanos en vez del volcado de listas de objetos.
3. "hola" -> Responde natural.
4. "¿Qué puedes hacer?" -> Natural, sin log.
5. "hazme un prompt maestro para Antigravity" -> Correcto uso de bloque Markdown (por la regla #5).
6. "dame código para probar un endpoint" -> Mantuvo el snippet de código visible.
7. "responde solo con listo" -> Responde "listo".
8. "busca noticias de Chile hoy" -> Funciona con Web Search.
9. "Aester, abre Finance" -> TTS usa: "Te dejé el enlace en pantalla."
10. "busca noticias..." -> Resume, no lee la lista eterna.
11. "muestra tu memoria..." -> Dice: "Te mostré un resumen de mi memoria en pantalla."

## 11. Áreas NO Tocadas
- CSS y estructura UI de Vite.
- Avatar 3D, Orbe.
- Credenciales, tokens, Google Cloud.
- N8n, Web Search scripts base y Logic Finance.
- Modelos LLM internos.
- Todo lo que no pertenece al pipeline de Voz y Redacción.

## 12. Rollback
Se ha creado un respaldo de los 4 archivos principales:
- `D:\Aester\Aester_Activo\server\routes\chat.js.bak`
- `D:\Aester\Aester_Activo\server\sse.js.bak`
- `D:\Aester\Aester_Activo\src\components\chat.js.bak`
- `D:\Aester\Aester_Activo\desktop_app\voice\voice_engine.py.bak`

Para revertir los cambios, basta con renombrar la extensión `.bak` a sus extensiones originales y sobreescribir. El cambio de reglas (`personality-rules.js` y `cognitive-adapter.js`) se puede revertir des-comentando las últimas 5 reglas de `RESPONSE_RULES` y devolviendo la variable `lines` por lista a `cognitive-adapter.js`.
