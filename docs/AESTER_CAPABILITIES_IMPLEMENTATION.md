# Aester Capabilities Implementation

Fecha: 2026-06-17
Version de trabajo: `C:\Users\salaz\OneDrive\Desktop\Aester-Jarvis-UI-CLEAN-ORIGINAL`
Checkpoint: `C:\Users\salaz\OneDrive\Desktop\Aester-checkpoints\Aester-Capabilities-Phase0-20260617-223349.zip`

## Que se implemento

- Roadmap de capacidades: `docs/AESTER_CAPABILITIES_ROADMAP.md`.
- Barra de input mas limpia y delgada, sin cambiar layout general ni paneles.
- Voz basica funcional con Web Speech API desde el navegador.
- Selector de voz:
  - `Voz basica`
  - `Edge TTS`
  - `Voz premium futura` deshabilitada
  - `Silencio`
  - `Probar voz`
- Backend TTS mas robusto:
  - motor `browser`
  - motor `edge`
  - motor `silent`
  - placeholder seguro `piper`
  - fallback del frontend a Web Speech si el blob falla o el autoplay bloquea.
- Microfono:
  - clic: dictado puntual
  - doble clic: modo escucha liviano
  - frase de activacion: `Hola Aester`
  - estados visuales `listening`, `continuous`, `error`
  - envio automatico del texto transcrito.
- Ollama:
  - se mantiene streaming existente.
  - `qwen2.5:3b` como modelo principal.
  - `qwen2.5:1.5b` y `phi3:mini` como fallback.
  - `num_predict` por defecto ajustado a 120.
  - errores y fallback local ya existentes conservados.
- Personalidad:
  - prompt cercano y breve conservado.
  - deteccion de `Modo acompanamiento`.
  - reglas de acompanamiento sin diagnosticar ni presentarse como profesional clinico.
- Acciones locales seguras:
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
- n8n preparado:
  - `server/aester/n8n-client.js`
  - allowlist de acciones n8n
  - `.env.example` con `N8N_BASE_URL` y `N8N_WEBHOOK_SECRET`
  - payload compatible con webhook `aester-action`.
- Proteccion interna basica:
  - `server/aester/safety.js`
  - allowlist de acciones locales
  - acciones sensibles marcadas
  - bloqueo de rutas criticas en herramientas de archivos
  - sanitizacion basica de texto.

## Que quedo preparado

- Piper TTS local queda documentado y visible como `Voz premium futura`, pero no se descargaron modelos.
- Edge TTS queda configurable con `AESTER_EDGE_TTS_VOICE=es-CL-LorenzoNeural`.
- Telegram, clima, Gmail avanzado, documentos, imagenes y otras automatizaciones quedan listas para pasar por n8n.
- Reproduccion directa real de Spotify queda como integracion futura por API/n8n, sin credenciales en codigo.

## Como probar

Primero iniciar:

```powershell
npm run dev
```

Abrir:

```text
http://localhost:8001
```

API:

```text
http://localhost:9999
```

## Probar voz

1. Ir a `Nucleo de Aester > Voz`.
2. Confirmar que `Voz basica` este activa.
3. Presionar `Probar voz`.
4. Si no suena, hacer clic en cualquier parte de la app y probar otra vez.
5. Si Edge TTS esta instalado, seleccionar `Edge TTS` y probar.

Endpoint:

```powershell
Invoke-WebRequest -UseBasicParsing http://localhost:9999/api/tts/engines
```

## Probar microfono

1. Clic en el boton de microfono.
2. Hablar una frase corta.
3. Al terminar, Aester debe enviar el texto al chat.
4. Doble clic en el microfono para activar modo escucha.
5. Decir `Hola Aester` y luego el pedido.

Notas:

- Depende de Web Speech API y permisos del navegador/PySide/Chromium.
- Si el navegador bloquea permisos, Aester muestra mensaje de error.

## Probar Ollama

1. Abrir Ollama local.
2. Verificar modelos:

```powershell
ollama list
```

3. Recomendado:

```powershell
ollama pull qwen2.5:3b
ollama pull qwen2.5:1.5b
```

4. Enviar una pregunta normal al chat.
5. Si Ollama falla, Aester debe responder con fallback local claro.

## Probar Spotify

Frases:

```text
abre Spotify
pon musica en Spotify
busca Soda Stereo en Spotify
```

Resultado:

- Si se detecta app instalada, intenta abrirla.
- Si no, abre Spotify Web/busqueda web.

## Probar YouTube

Frases:

```text
abre YouTube
pon musica en YouTube
busca musica para concentrarme en YouTube
```

Resultado:

- Abre YouTube o YouTube Music con busqueda.

## Probar busqueda web

Frases:

```text
busca en internet noticias actuales de Chile
busca en Google precio del dolar hoy
```

Resultado:

- Abre el navegador con busqueda precisa.
- Aester no inventa resultados actuales.

## Probar n8n

Configurar `.env`:

```env
N8N_BASE_URL=http://localhost:5678
N8N_WEBHOOK_SECRET=
```

Crear webhook n8n:

```text
POST /webhook/aester-action
```

Payload esperado:

```json
{
  "action": "send_telegram_message",
  "data": {
    "message": "Hola, soy Aester. Esto es una prueba."
  },
  "source": "aester"
}
```

Respuesta esperada:

```json
{
  "success": true,
  "message": "Accion ejecutada correctamente",
  "data": {}
}
```

Frases:

```text
envia un mensaje por Telegram de prueba
quiero saber el clima
genera una imagen de prueba
```

Si n8n no esta abierto, Aester debe responder que n8n no esta disponible.

## Probar modo acompanamiento

Frases:

```text
Aester, necesito contarte algo
Aester, tengo que decirte algo
Aester, necesito hablar
```

Resultado:

- Aester responde con tono mas calmado.
- Ayuda a ordenar ideas.
- No diagnostica.
- No se presenta como terapeuta o psicologo profesional.

## Probar Gmail

Frases:

```text
abre Gmail
redacta un correo para...
```

Regla:

- Aester puede redactar.
- No envia correos automaticamente.
- Envio real requiere confirmacion y/o n8n.

## Probar documentos

Primera etapa preparada por acciones/automatizaciones. Para trabajo periodistico, pedir:

```text
ayudame a redactar una noticia sobre...
```

La estructura esperada debe incluir titular, bajada, cuerpo, contexto, citas y fuentes pendientes. Creacion `.docx` queda para la siguiente iteracion si se autoriza integrar libreria.

## Probar proteccion interna

- Intentar pedir acciones destructivas como borrar archivos.
- Aester no debe ejecutar borrados, movimientos ni comandos arbitrarios.
- Acciones sensibles requieren confirmacion o quedan bloqueadas.
- Secretos deben ir en `.env`, no en codigo.

## Que requiere credenciales

- Telegram real via n8n.
- Gmail draft via n8n/API.
- Clima si se usa una API privada.
- Imagenes si se usa un proveedor externo.
- Spotify API real.

## Que requiere internet

- Web Speech puede depender de voces instaladas/navegador.
- Edge TTS.
- Busquedas web.
- Google Scholar.
- Spotify Web.
- YouTube.
- n8n si sus workflows llaman servicios externos.

## Como volver atras

1. Cerrar el dev server.
2. Respaldar cualquier archivo creado despues si hace falta.
3. Extraer el checkpoint:

```text
C:\Users\salaz\OneDrive\Desktop\Aester-checkpoints\Aester-Capabilities-Phase0-20260617-223349.zip
```

4. Reemplazar la carpeta actual solo si quieres volver completamente al estado anterior.

## Verificaciones hechas

- `npm run build`: OK.
- `node --check server/tts.js`: OK.
- `node --check server/aester/tools.js`: OK.
- `node --check server/aester/n8n-client.js`: OK.
- `node --check server/aester/safety.js`: OK.
- `node --check server/aester/router.js`: OK.
- `node --check server/aester/persona.js`: OK.
- `GET /api/tts/engines`: OK, motor activo `browser`.
- UI local `http://localhost:8001`: carga OK.
- Chat local con `estado del sistema`: OK.
- Consola navegador: sin errores.
- `save_note_local`: probado y artefacto de prueba eliminado.

## Referencias de voz investigadas

- Piper samples: https://rhasspy.github.io/piper-samples/
- Piper voices: https://huggingface.co/rhasspy/piper-voices
- Piper repository: https://github.com/rhasspy/piper
- edge-tts: https://github.com/rany2/edge-tts
- Web Speech API: https://developer.mozilla.org/en-US/docs/Web/API/Web_Speech_API

