# Aester Capabilities Roadmap

Fecha: 2026-06-17
Carpeta oficial: `C:\Users\salaz\OneDrive\Desktop\Aester-Jarvis-UI-CLEAN-ORIGINAL`
Checkpoint de seguridad: `C:\Users\salaz\OneDrive\Desktop\Aester-checkpoints\Aester-Capabilities-Phase0-20260617-223349.zip`

## Principio de trabajo

Esta fase agrega capacidades reales sobre la version estable actual. No hay migracion de carpetas antiguas, no se reemplaza la carpeta actual y no se copian archivos desde otros proyectos.

El backend activo ya vive en `server/`. Por eso las nuevas capacidades se integran primero en la arquitectura existente de Node/Express:

- Chat y streaming: `server/routes/chat.js`, `server/aester/core.js`, `server/aester/ollama.js`
- Personalidad: `server/aester/persona.js`
- Herramientas locales: `server/aester/router.js`, `server/aester/tools.js`
- Voz/TTS: `server/tts.js`, `server/routes/tts-routes.js`, `src/components/chat.js`
- Entrada de voz: `src/components/chat.js`, `src/components/voice.js`, `server/routes/voice.js`
- Documentacion: `docs/`

Las carpetas `backend/`, `actions/` e `integrations/` quedan como puntos de organizacion documentada, pero no se duplica runtime si eso mete fragilidad.

## Que se va a tocar

- Barra de input/chat, solo a nivel de CSS y microcomportamiento.
- Flujo de voz de respuestas: selector de motor, fallback Web Speech, endpoint TTS y prueba de voz.
- Microfono: Web Speech API para transcripcion rapida y modo escucha liviano con indicador visible.
- Ollama/Qwen: configuracion, timeouts, fallback, prompt de personalidad y errores claros.
- Acciones locales seguras: abrir Spotify/YouTube/Gmail/Chrome, busqueda web, notas locales, estado del sistema y carpetas permitidas.
- n8n: cliente HTTP preparado, `.env.example` y rutas seguras sin credenciales.
- Documentacion final de pruebas y rollback.

## Que NO se va a tocar

- Orbe.
- Layout general.
- Colores generales de la interfaz.
- Panel derecho ya corregido.
- Panel izquierdo.
- Nucleo visual.
- Launcher Python, salvo necesidad critica.
- Animacion Three.js, salvo bug imprescindible.
- Migraciones antiguas, carpetas historicas o reemplazos desde otros proyectos.

## Fases

### Fase 0 - Checkpoint y mapa

Estado: en curso.

- Crear backup de seguridad de la version actual.
- Crear este roadmap.
- Definir alcance y exclusiones.
- Dividir trabajo en checkpoints verificables.

### Fase 1 - Barra de input minimalista

Objetivo: cambiar la sensacion de caja pesada por una barra flotante premium, sin redisenar la app.

Cambios previstos:

- Ajustar `.chat-input-bar`, `.chat-input`, `.chat-attach-btn`, `.chat-mic-btn` y `.chat-send-btn`.
- Mantener escribir, enviar, adjuntar y microfono.
- Evitar cambios en layout del panel de chat.

Verificacion:

- `npm run build`
- Abrir app local y comprobar que el chat sigue enviando mensajes.

### Fase 2 - Voz funcional

Objetivo: cuando Aester responda por texto, tambien debe hablar.

Diagnostico inicial confirmado:

- Existe endpoint `POST /api/tts`.
- `src/components/chat.js` llama a `speakText()` al finalizar la respuesta.
- `ttsEnabled` existe y esta activo por defecto.
- El flujo genera un blob y dispara `tts-play` si `/api/tts` responde bien.
- Riesgo actual: `server/tts.js` depende de `python3 -m edge_tts` en Windows y una instalacion que puede no existir.
- El microfono del chat ya usa Web Speech API, pero falta envio automatico/fallback mas claro y modo escucha.

Implementacion prevista:

- Agregar motor `browser` para Web Speech API como fallback inmediato.
- Mantener `edge` como opcion configurable si `edge-tts` esta instalado.
- Agregar `silent`.
- Agregar prueba de voz desde UI.
- Hacer que errores de TTS no rompan el chat.

Opciones de voz investigadas:

- Web Speech API: liviana y rapida, depende de voces del navegador/sistema.
- Piper TTS: local, rapido y con voces ONNX. El repo historico `rhasspy/piper` esta bajo MIT y las voces `rhasspy/piper-voices` indican licencia MIT. Candidatos masculinos ligeros:
  - `es_ES-carlfm-x_low`, aprox. 28 MB.
  - `es_ES-davefx-medium`, aprox. 63 MB.
  - `es_MX-ald`, aprox. 85 MB entre calidades.
  - `es_MX-claude-high`, aprox. 63 MB.
- Edge TTS: buena calidad y voz `es-CL-LorenzoNeural`, pero es semilocal/online y depende de paquete Python e internet.
- Coqui TTS/XTTS: mayor calidad potencial, pero mas pesado y menos conveniente para 16 GB RAM si la prioridad es fluidez.

Decision inicial:

- Implementar Web Speech como voz basica funcional.
- Dejar Piper documentado como opcion premium local futura, sin descargar modelos.
- Mantener Edge TTS como opcion configurable, sin instalar dependencias automaticamente.

### Fase 3 - Microfono y conversacion natural

Objetivo: hablarle a Aester, transcribir, enviar al chat y recibir texto + voz.

Cambios previstos:

- Boton de microfono funcional con estados `listening`, `thinking`, `responding`, `error`.
- Transcripcion con Web Speech API (`es-CL`).
- Envio automatico del texto final.
- Modo escucha opcional y visible.
- Activacion liviana por frase `Hola Aester`.

Limitacion esperada:

- Web Speech Recognition depende de navegador/Chromium y permisos. Si no esta disponible, se muestra fallback claro.

### Fase 4 - Ollama/Qwen conversacional

Objetivo: respuestas naturales, breves y fluidas con Ollama local.

Estado actual:

- Ya existe `server/aester/ollama.js` con streaming, `keep_alive`, timeouts, fallback y logs.
- Modelo principal actual: `qwen2.5:3b`.
- Fallback actual: `qwen2.5:1.5b`, `phi3:mini`.

Cambios previstos:

- Ajustar `num_predict` a 120 por defecto para voz/fluidez.
- Mejorar prompt de personalidad.
- Mejorar errores cuando Ollama esta apagado o el modelo no esta instalado.
- Mantener streaming.

### Fase 5 - Personalidad y modo acompanamiento

Objetivo: Aester cercano, calido, juvenil, breve, util y no robotico.

Cambios previstos:

- Extender `server/aester/persona.js`.
- Detectar frases como "necesito contarte algo" o "necesito hablar".
- Activar "Modo acompanamiento".
- Acompanar sin diagnosticar ni presentarse como profesional clinico.
- Recomendar ayuda humana si detecta riesgo serio.

### Fase 6 - Acciones locales

Objetivo: primeras acciones reales y seguras.

Acciones:

- `open_spotify`
- `play_spotify_placeholder`
- `open_youtube`
- `play_youtube_music`
- `open_chrome_search`
- `search_web`
- `search_scientific_paper`
- `system_status`
- `save_note_local`
- `open_folder`

Reglas:

- Usar allowlist.
- No borrar, mover ni instalar sin confirmacion.
- No hardcodear credenciales.
- Abrir busquedas cuando no haya API.

### Fase 7 - n8n

Objetivo: preparar n8n como manos de Aester.

Cambios previstos:

- Crear cliente n8n sin credenciales.
- Variables:
  - `N8N_BASE_URL=http://localhost:5678`
  - `N8N_WEBHOOK_SECRET=`
- Payload:

```json
{
  "action": "nombre_accion",
  "data": {},
  "source": "aester"
}
```

Acciones preparadas:

- `send_telegram_message`
- `create_task`
- `save_note`
- `daily_summary`
- `weather_request`
- `spotify_action`
- `youtube_action`
- `gmail_draft`
- `word_document`
- `image_generation_request`

### Fases 8 a 13 - Integraciones avanzadas

Se preparan por rutas seguras y placeholders operativos:

- Telegram via n8n.
- Gmail: redactar primero, enviar solo con confirmacion.
- Word/documentos: borradores locales y estructura periodistica.
- Imagenes: accion abstracta, sin APIs pagas ni modelos pesados.
- Clima: ubicacion configurable, sin API keys en codigo.
- Busqueda web: abrir busqueda precisa o derivar a n8n.

### Fase 14 - Proteccion interna

Objetivo: que Aester no ejecute acciones peligrosas ni se rompa solo.

Cambios previstos:

- Validacion de acciones.
- Allowlist.
- Bloqueo de rutas criticas.
- Confirmacion para acciones sensibles.
- Logs simples.
- Timeouts.
- Uso exclusivo de `.env` para secretos.
- Documentacion de riesgos.

### Fase 15 - Optimizacion

Objetivo: fluidez en Samsung Galaxy Book con 16 GB RAM.

Reglas:

- No cargar modelos pesados.
- No procesos infinitos sin control.
- Streaming.
- Timeouts.
- Lazy loading.
- Fallback si voz/Ollama/n8n fallan.

### Fase 16 - Documentacion final

Archivo esperado: `docs/AESTER_CAPABILITIES_IMPLEMENTATION.md`

Debe cubrir:

- Que se implemento.
- Que quedo preparado.
- Como probar voz, microfono, Ollama, Spotify, YouTube, busqueda web, n8n, modo acompanamiento, Gmail, documentos y proteccion interna.
- Que requiere credenciales.
- Que requiere internet.
- Como volver atras desde el checkpoint.

## Criterios minimos de aceptacion

- La interfaz no se rompe.
- El input se ve como barra moderna, no como caja pesada.
- Aester responde por texto.
- Aester habla con voz funcional.
- El microfono funciona o queda con fallback claro.
- Ollama responde con streaming.
- Hay manejo de errores si Ollama se cae.
- Spotify y YouTube se pueden abrir.
- Aester puede guardar una nota local.
- n8n queda preparado.
- No se guardan secretos en codigo.
- Hay capa basica de proteccion.
- Todo queda documentado.

