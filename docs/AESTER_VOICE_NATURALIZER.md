# AESTER VOICE NATURALIZER

## Objetivo
Mantener dos versiones de la respuesta de Aester:
1. `textResponse`: Lo que se muestra completo en pantalla (UI / Telegram).
2. `spokenResponse`: Lo que se manda al motor TTS/Voz.

Aester puede escribir de forma extensa y detallada, pero su voz debe ser conversacional, breve y libre de jerga técnica impronunciable.

## Implementación
Se implementó un módulo interceptor (`server/aester/voice/voice-naturalizer.js`) que procesa la respuesta final de la API (`/api/chat`) y devuelve un string purificado para la síntesis de voz. Este módulo aplica reglas específicas basadas en expresiones regulares y coincidencias de texto.

## Reglas de Naturalización de Voz

### 1. Emojis
**Regla:** Se eliminan los emojis del texto hablado.
**Ejemplo Text:** "Mi rey 💙"
**Ejemplo Voz:** "Mi rey"

### 2. URLs y Enlaces
**Regla:** Se eliminan las URLs completas (https://...) para que el TTS no las deletree.
**Ejemplo Text:** "Aquí tienes: https://script.google.com/..."
**Ejemplo Voz:** "Aquí tienes: Te dejé el enlace en pantalla."
*Si hay múltiples enlaces:* "Te dejé los enlaces escritos para que los revises."

### 3. Resultados de Web Search
**Regla:** Se detecta la huella de búsqueda ("Encontré esto: 1.") y se resume.
**Ejemplo Text:** (Lista de 5 noticias con títulos largos y URLs)
**Ejemplo Voz:** "Encontré algunos resultados. Te resumo los principales y te dejé las fuentes escritas."

### 4. Herramientas: Finance, Docs y Drive
**Regla:** Las rutas largas y webhooks (Google Scripts, Docs) son omitidas. Se avisa al usuario de la acción.
**Ejemplo Text:** "Creé tu archivo en docs.google.com/document/d/xyz"
**Ejemplo Voz:** "Creé tu archivo. Te dejé el enlace al documento en pantalla."

### 5. Memoria Visible
**Regla:** El volcado formateado de memoria no debe ser leído completo.
**Ejemplo Text:** "Claro, mi rey 🧠✨ Esto es lo principal que tengo registrado: 1. Proyectos..."
**Ejemplo Voz:** "Te mostré un resumen de mi memoria en pantalla."

### 6. Markdown y Formato
**Regla:** Se eliminan símbolos inútiles para la voz como asteriscos, numerales y bloques de código, reemplazándolos con avisos descriptivos.
**Ejemplo Text:** "```javascript console.log() ```"
**Ejemplo Voz:** "[código en pantalla]"

### 7. Límite de Longitud
**Regla:** Si la respuesta limpia supera los 600 caracteres, la voz solo lee las primeras dos oraciones y avisa del resto.
**Ejemplo Voz:** "Oración uno. Oración dos. Te dejé el resto del detalle escrito en pantalla."

### 8. Modo Literal (Bypass)
**Regla:** Si la petición a la API de chat incluye `voiceMode: "literal"`, el naturalizador se salta todas las reglas y devuelve el string exacto.

## Pruebas Superadas
- **Emojis:** Removidos con éxito.
- **Finance (Link largo):** Retorna frase natural sin el hipervínculo largo.
- **Web Search (Noticias de Chile):** Reconoce la lista estructurada y resume.
- **Memoria ("muestra tu memoria"):** Reconoce la huella del visor de memoria y avisa con una frase corta.
- **Modo Literal:** La inyección de la flag `voiceMode` anula el filtro exitosamente.

## Rollback
Para desactivar la naturalización, dirígete a `server/routes/chat.js` y remueve la importación de `buildSpokenResponse` y su inyección en la función `withTextAliases()`.
