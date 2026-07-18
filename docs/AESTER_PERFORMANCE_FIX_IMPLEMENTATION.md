# Aester Performance Fix - Implementacion

Fecha: 2026-06-18

## Checkpoint

`C:\Users\salaz\OneDrive\Desktop\Aester-checkpoints\Aester-Performance-Recovery-Checkpoint-20260618-224721.zip`

Este checkpoint corresponde a la recuperacion del trabajo despues del reinicio/cierre de Codex.

Checkpoint adicional de la recuperacion de estabilidad:

`C:\Users\salaz\OneDrive\Desktop\Aester-checkpoints\Aester-Stability-Recovery-Checkpoint-20260622-210001.zip`

## Recuperacion urgente: estabilidad visual y Ollama

Problemas revisados:

- La interfaz podia verse borrosa/pixelada por reglas responsive que aplicaban
  `transform: scale(...)` a paneles completos. En Chromium/QWebEngine ese escalado
  rasteriza texto y bordes. El orbe/canvas no fue modificado.
- Habia procesos Node antiguos en `8001` y `9999` respondiendo de forma irregular.
  Se reiniciaron solo procesos Node de esta carpeta oficial.
- Ollama en `127.0.0.1:11434` se verifico directamente con `/api/tags`.

Correcciones aplicadas:

- `style.css`: se agrego una proteccion final para que los paneles principales no
  usen `transform: scale(...)` en escritorio/tablet angosto. Esto evita pixelado sin
  cambiar colores, orbe ni layout principal.
- `server/aester/ollama.js`: `/api/model-status` ahora tiene una fecha limite corta
  para salud de Ollama. Si `11434/api/tags` queda colgado, Aester marca Ollama como
  offline en vez de quedarse esperando.
- `server/aester/core.js`: el mensaje offline visible queda breve:
  `Ollama no esta activo. Abre Ollama o ejecuta \`ollama serve\`, y luego vuelve a intentar.`
- `src/components/chat.js`: las consultas visuales de estado usan timeout; si
  `/api/status` o `/api/model-status` demoran, la interfaz sigue usable.

Estado validado:

- Frontend `http://127.0.0.1:8001/`: HTTP 200.
- Backend `http://127.0.0.1:9999/api/status`: HTTP 200.
- `http://127.0.0.1:9999/api/model-status`: responde y reporta
  `qwen2.5:1.5b` como modelo normal.
- Ollama online: `qwen2.5:1.5b` y `qwen2.5:3b` estan instalados.
- Ollama offline simulado contra puerto invalido: devuelve `ollama_offline`
  con mensaje breve, sin romper frontend/backend.

Pruebas manuales utiles:

```powershell
Invoke-WebRequest -UseBasicParsing http://127.0.0.1:11434/api/tags
Invoke-WebRequest -UseBasicParsing http://127.0.0.1:9999/api/status
Invoke-WebRequest -UseBasicParsing http://127.0.0.1:9999/api/model-status
ollama list
ollama serve
ollama pull qwen2.5:1.5b
```

Si Ollama esta apagado:

1. La interfaz debe abrir igual.
2. El backend debe seguir respondiendo.
3. Abrir Ollama o ejecutar:

```powershell
ollama serve
```

Si falta `qwen2.5:1.5b`:

```powershell
ollama pull qwen2.5:1.5b
```

## Aester Ollama Safe Mode

Safe Mode agrega fusibles alrededor de Ollama para que Aester siga vivo aunque el
motor local este apagado, lento, colgado o se reinicie.

### Que pasaba

- `model-status` podia depender de `11434/api/tags` cuando Ollama estaba lento.
- Varias generaciones simultaneas podian abrir multiples streams contra Ollama.
- Si Ollama tardaba o caia, el backend podia quedar esperando demasiado antes de
  devolver una respuesta util.

### Que se corrigio

- `AESTER_OLLAMA_SAFE_MODE=true` queda configurado por defecto.
- `/api/model-status` usa cache de salud por `AESTER_OLLAMA_HEALTH_CACHE_MS`
  y timeout duro `AESTER_OLLAMA_HEALTH_TIMEOUT_MS`.
- Solo se permite una generacion de Ollama a la vez. Si llega otra, Aester
  responde:
  `Estoy terminando una respuesta, dame un segundo.`
- Si Ollama esta offline, el chat responde breve:
  `Ollama no esta activo. Abre Ollama o ejecuta \`ollama serve\`, y luego vuelve a intentar.`
- Los errores de Safe Mode se registran resumidos en:
  `data/aester/logs/ollama_safe_mode.log`

### Configuracion Safe Mode

```env
AESTER_OLLAMA_SAFE_MODE=true
AESTER_OLLAMA_HEALTH_TIMEOUT_MS=2500
AESTER_OLLAMA_HEALTH_CACHE_MS=15000
AESTER_OLLAMA_MAX_ATTEMPTS=1
AESTER_OLLAMA_KEEP_ALIVE=5m
AESTER_FAST_TIMEOUT_MS=18000
AESTER_NORMAL_TIMEOUT_MS=25000
AESTER_DEEP_TIMEOUT_MS=45000
```

La conversacion normal sigue usando `qwen2.5:1.5b`. `qwen2.5:3b` queda para modo
profundo explicito.

### Como probar Ollama

```powershell
Invoke-WebRequest -UseBasicParsing http://127.0.0.1:11434/api/tags
Invoke-WebRequest -UseBasicParsing http://127.0.0.1:9999/api/model-status
Invoke-WebRequest -UseBasicParsing http://127.0.0.1:9999/api/status
```

### Si Ollama se cae

1. Aester debe seguir abriendo la interfaz.
2. El backend debe seguir respondiendo.
3. Abrir Ollama o ejecutar:

```powershell
ollama serve
```

### Si `qwen2.5:1.5b` sigue lento

- Mantener Safe Mode activo.
- Bajar temporalmente `AESTER_OLLAMA_NUM_PREDICT` a `80`.
- Probar `AESTER_FAST_TIMEOUT_MS=15000`.
- No descargar modelos sin confirmacion.

Modelo ultraliviano opcional recomendado si se quiere instalar uno mas adelante:
`qwen2.5:0.5b` si esta disponible para Ollama en el equipo.

### Archivos tocados en Safe Mode

- `.env`
- `.env.example`
- `server/aester/ollama.js`
- `server/aester/core.js`
- `docs/AESTER_PERFORMANCE_FIX_IMPLEMENTATION.md`

## Aester Ultra Fast Response Mode

Checkpoint:

`C:\Users\salaz\OneDrive\Desktop\Aester-checkpoints\Aester-Ultra-Fast-Mode-Checkpoint-20260622-214212.zip`

### Diagnostico de velocidad

Pruebas ejecutadas con `qwen2.5:1.5b`:

- Ollama directo, prompt minimo `Responde solo con: listo`:
  - primer token: ~7199 ms.
  - total: ~7471 ms.
  - resultado: `listo`.
- Aester antes del modo ultra rapido, mismo prompt:
  - total: ~25489 ms.
  - resultado: fallback local por timeout.
- Aester con Ultra Fast Mode:
  - `hola`: ~178 ms, sin LLM.
  - `estas ahi`: ~33 ms, sin LLM.
  - `como estas hoy`: ~24 ms, sin LLM.
  - `que puedes hacer`: ~26 ms, sin LLM.
  - `responde solo con listo`: ~29 ms, sin LLM.
  - pregunta breve con LLM (`dime una idea breve para ordenar mi dia`): ~9206 ms.

Conclusion: Ollama directo no es instantaneo en este PC, pero Aester tambien estaba
pagando demasiado costo para mensajes simples. La solucion fue evitar Ollama en
frases basicas y usar prompt minimo en conversacion corta.

### Que se redujo

- Saludos y frases basicas se responden antes del router premium.
- Mensajes ultra simples no cargan memoria profunda ni modulos premium.
- Conversacion breve usa modo `brief` con:
  - `num_ctx`: 512.
  - `num_predict`: 60.
  - timeout ultra rapido configurable.
  - prompt minimo de Aester.
- El contexto ultra rapido solo lee perfil/preferencias basicas, maximo unas lineas.
- Ollama registra `first_token_ms` para medir tiempo hasta primer token.

### Configuracion

```env
AESTER_ULTRA_FAST_MODE=true
AESTER_ULTRA_FAST_CONTEXT_CHARS=360
AESTER_ULTRA_FAST_MAX_INPUT_CHARS=180
AESTER_ULTRA_FAST_TIMEOUT_MS=18000
AESTER_FAST_MODEL=
AESTER_OLLAMA_FIRST_TOKEN_TIMEOUT_MS=18000
```

`AESTER_FAST_MODEL` queda vacio por defecto. Si mas adelante se instala un modelo
mas liviano, se puede configurar ahi sin tocar codigo. No se descarga nada
automaticamente.

Modelo ultraliviano opcional a evaluar manualmente:

```powershell
ollama pull qwen2.5:0.5b
```

Luego:

```env
AESTER_FAST_MODEL=qwen2.5:0.5b
```

### Respuestas locales sin LLM

Estas frases responden casi de inmediato sin llamar a Ollama:

- `hola`
- `estas ahi`
- `como estas hoy`
- `que puedes hacer`
- `responde solo con listo`
- `modo rapido`
- `modo ultra rapido`
- `gracias`

### Como probar velocidad

```powershell
Invoke-RestMethod -Method Post http://127.0.0.1:9999/api/chat `
  -ContentType 'application/json' `
  -Body '{"message":"hola"}'

Invoke-RestMethod -Method Post http://127.0.0.1:9999/api/chat `
  -ContentType 'application/json' `
  -Body '{"message":"responde solo con listo"}'

Invoke-WebRequest -UseBasicParsing http://127.0.0.1:9999/api/model-status
```

Revisar tiempos y primer token en:

`data/aester/logs/ollama_safe_mode.log`

### Archivos tocados en Ultra Fast Mode

- `.env`
- `.env.example`
- `server/aester/core.js`
- `server/aester/ollama.js`
- `server/aester/persona.js`
- `server/aester/performance.js`
- `docs/AESTER_PERFORMANCE_FIX_IMPLEMENTATION.md`

## Que causaba o podia causar lag

- Modulos premium importados al inicio aunque no se usaran.
- FlexSearch cargado al arrancar y reconstruido por busqueda.
- Memoria premium consultada en todos los mensajes.
- Web Speech actualizando el input con parciales.
- Ollama con contexto mas alto y varios intentos por defecto.
- Logs repetitivos en flujos de voz.
- Riesgo de procesos duplicados si se reiniciaba manualmente varias veces.

## Optimizaciones aplicadas

- Nuevo `server/aester/performance.js` con:
  - `AESTER_PERFORMANCE_MODE`.
  - limites de memoria/contexto.
  - configuracion de voice-first.
  - logging moderado en `data/aester/logs/performance.log`.
- `server/routes/status.js` expone `performance` y `voice`.
- `server/aester/tools.js` ahora carga bajo demanda:
  - `semantic-scholar.js`.
  - `document-tools.js`.
  - `journalism-tools.js`.
  - `finance-tools.js`.
  - `creative-tools.js`.
  - `premium-memory.js`.
  - `premium-safety.js` solo si hay error de validacion.
- `server/aester/memory/premium-memory.js`:
  - FlexSearch lazy-load.
  - cache de indice.
  - limite de items.
  - limite de contexto premium.
- `server/aester/core.js`:
  - evita memoria premium profunda en mensajes simples.
  - registra tiempos de memoria solo como log diagnostico moderado.
- `server/aester/ollama.js`:
  - `num_ctx` por defecto 1024.
  - `num_predict` 120.
  - `timeout` 20s.
  - `keep_alive` 10m.
  - `max_fallback_attempts` 1.
- `src/components/chat.js`:
  - Web Speech procesa solo finales.
  - wake word con debounce.
  - no envia parciales a Ollama.
  - estado visible: Listo, Escuchando, Procesando, Hablando, Silencio, Error.
  - saludo inicial con voz y cooldown.
  - escucha continua apagada por defecto.
- `src/components/nucleus-toggle.js`:
  - `Nucleo de Aester` ocultable.
  - estado persistente en `localStorage`.

## Configuracion

En `.env` o `.env.example`:

```env
AESTER_PERFORMANCE_MODE=true
AESTER_LITE_MODE=true
AESTER_MEMORY_CONTEXT_LIMIT=4
AESTER_PREMIUM_MEMORY_LIMIT=3
AESTER_PROMPT_CONTEXT_CHARS=900
AESTER_PREMIUM_CONTEXT_CHARS=650
AESTER_VERBOSE_LOGS=false

AESTER_OLLAMA_NUM_CTX=1024
AESTER_OLLAMA_NUM_PREDICT=120
AESTER_OLLAMA_TIMEOUT=30
AESTER_DEFAULT_MODEL=qwen2.5:1.5b
AESTER_DEEP_MODEL=qwen2.5:3b
AESTER_FAST_TIMEOUT_MS=20000
AESTER_NORMAL_TIMEOUT_MS=30000
AESTER_DEEP_TIMEOUT_MS=45000
AESTER_OLLAMA_KEEP_ALIVE=10m
AESTER_OLLAMA_MAX_ATTEMPTS=1
```

## Correccion urgente: Qwen 3B y timeouts

- Conversacion normal usa `AESTER_DEFAULT_MODEL=qwen2.5:1.5b`.
- `qwen2.5:3b` queda reservado como `AESTER_DEEP_MODEL` para modos `code`, `smart`, `research` y `technical`.
- Si `qwen2.5:1.5b` no esta instalado, Aester usa el modelo instalado mas liviano que encuentre y recomienda:
  `ollama pull qwen2.5:1.5b`
- Timeouts por perfil:
  - rapido/voz: 20s.
  - normal: 30s.
  - profundo: 45s.
- Si Ollama tarda demasiado, la respuesta visible queda breve:
  `El motor local esta lento. Puedo seguir en modo rapido mientras lo revisamos.`

## Diagnostico definitivo de fallas

Fecha: 2026-06-23.

Checkpoint creado antes de tocar archivos:

```text
C:\Users\salaz\OneDrive\Desktop\Aester-checkpoints\Aester-Definitive-Rescue-Checkpoint-20260622-220132.zip
```

### Que fallaba

- El frontend y el backend estaban vivos, pero Ollama podia quedar lento o inaccesible y Aester seguia intentando llamar al motor local.
- El chat tenia un fallback visual antiguo con texto tecnico: `TIMEOUT` y caracteres no legibles.
- Si Ollama tardaba, el usuario veia un error largo o tecnico en vez de una respuesta natural.

### Que se corrigio

- `server/aester/ollama.js` ahora tiene `AESTER_LOCAL_ONLY_FALLBACK=true`.
- Si Ollama esta offline, no responde o hace timeout, Aester activa un modo local temporal durante `AESTER_LOCAL_ONLY_COOLDOWN_MS=30000`.
- Durante ese cooldown, nuevas respuestas no vuelven a golpear Ollama en bucle; retornan de inmediato por fallback local.
- `server/aester/core.js` muestra un mensaje natural:
  `El motor local esta lento. Puedo seguir en modo rapido mientras lo revisamos.`
- `src/components/chat.js` ya no muestra mensajes antiguos de timeout ni texto chino visible.
- `/api/model-status` expone `localOnlyFallback`, `localOnlyActive`, `localOnlyReason` y `localOnlyRemainingMs`.

### Estado de Ollama en la prueba

- Ollama respondio en `http://127.0.0.1:11434/api/tags`.
- `qwen2.5:1.5b` esta instalado.
- `qwen2.5:3b` sigue instalado para modo profundo.
- `/api/model-status` respondio con `primaryModel=qwen2.5:1.5b` y `local_only_fallback=true`.

### Como probar manualmente

```powershell
Invoke-RestMethod http://127.0.0.1:11434/api/tags
Invoke-RestMethod http://localhost:9999/api/status
Invoke-RestMethod http://localhost:9999/api/model-status
```

Si Ollama esta apagado:

```powershell
ollama serve
```

Si falta el modelo rapido:

```powershell
ollama pull qwen2.5:1.5b
```

### Resultados verificados

- `npm run build`: correcto.
- `node --check` en `server/aester/ollama.js`, `server/aester/core.js`, `server/aester/performance.js` y `src/components/chat.js`: correcto.
- `python .\desktop_app\main.py --check`: correcto.
- `http://localhost:8001/`: HTTP 200.
- `http://localhost:9999/api/status`: HTTP 200.
- `http://localhost:9999/api/model-status`: HTTP 200.
- Respuestas basicas locales:
  - `hola`: 24 ms.
  - `estas ahi`: 3 ms.
  - `que puedes hacer`: 3 ms.
- Simulacion Ollama offline:
  - primer fallo: 48 ms.
  - segundo intento en modo local temporal: 2 ms.
- Simulacion Ollama lento:
  - timeout controlado: 1240 ms.
  - segundo intento en modo local temporal: 2 ms.
- Inspeccion visual en navegador:
  - `body`, `html` y `#app`: opacidad `1`, filtro `none`, puntero `auto`.
  - canvas/orbe visibles con `image-rendering:auto`.
  - input editable despues del intento de microfono.
  - sin clases globales de voz pegadas.

### Archivos tocados en este rescate

- `.env`
- `.env.example`
- `server/aester/ollama.js`
- `server/aester/core.js`
- `server/aester/performance.js`
- `src/components/chat.js`
- `docs/AESTER_PERFORMANCE_FIX_IMPLEMENTATION.md`

## Correccion urgente: microfono gris/congelado

- `src/components/chat.js` limpia siempre clases visuales globales al terminar, fallar o cancelar:
  `listening`, `processing`, `voice-active`, `wake-active`, `voice-blocked` y `blocked`.
- El microfono tiene timeout de silencio de 10s en escucha normal y 12s en escucha continua.
- Si Web Speech no esta disponible, se muestra aviso y el input de texto sigue usable.
- El click del microfono solo inicia escucha; no llama a Ollama hasta tener transcripcion final.
- Transcripciones parciales siguen desactivadas con `recognition.interimResults = false`.
- `style.css` neutraliza cualquier clase global de voz que pudiera bajar opacidad o aplicar gris a toda la app.

### Ajuste especifico para la app desktop

- QtWebEngine 6.11 inicia su renderer con Speech API deshabilitada. Aunque
  `SpeechRecognition` puede aparecer en JavaScript, llamar a `start()` bloquea la ventana.
- `desktop_app/main.py` inyecta `window.__AESTER_DESKTOP_APP__ = true` antes de cargar la
  pagina. En ese entorno, `chat.js` no inicia la API incompatible: muestra un aviso breve,
  limpia cualquier estado visual y devuelve el foco al input de texto.
- El navegador normal conserva su ruta Web Speech sin cambios.
- Qt concede solo `MediaAudioCapture` solicitado por `localhost`, `127.0.0.1` o `::1` y
  rechaza otros permisos u origenes.
- La limpieza remueve overlays de voz, `inert`, filtros, opacidad y bloqueos de puntero;
  tambien fuerza que el input quede habilitado y editable.

Verificacion del ajuste:

- `npm run build`: correcto.
- `node --check src/components/chat.js`: correcto.
- `python -m py_compile desktop_app/main.py`: correcto.
- `python desktop_app/main.py --check`: correcto.
- Frontend `http://localhost:8001`: HTTP 200.
- Backend `http://localhost:9999/api/status`: HTTP 200.
- Prueba automatizada en QWebEngine: opacidad `1`, filtro `none`, puntero `auto`, cero
  overlays de voz visibles e input editable despues de pulsar el microfono.

## Nucleo ocultable

- Boton pequeno `-` dentro del header del Nucleo.
- Boton `Nucleo` para volver a mostrarlo.
- No oculta el orbe.
- No elimina audio/clima.
- Guarda estado en `localStorage` con `aester-nucleus-hidden`.

## Como volver al checkpoint

1. Cerrar Aester.
2. Extraer el ZIP del checkpoint en una carpeta temporal.
3. Copiar archivos necesarios manualmente sobre la carpeta oficial.
4. No usar migracion automatica ni reemplazar sin revisar.

## Archivos tocados en esta fase

- `.env.example`
- `.env`
- `docs/AESTER_PERFORMANCE_FIX_PLAN.md`
- `docs/AESTER_PERFORMANCE_FIX_IMPLEMENTATION.md`
- `docs/AESTER_VOICE_FIRST_MODE.md`
- `server/index.js`
- `server/routes/status.js`
- `server/aester/performance.js`
- `server/aester/core.js`
- `server/aester/memory.js`
- `server/aester/memory/premium-memory.js`
- `server/aester/ollama.js`
- `server/aester/tools.js`
- `src/components/chat.js`
- `src/components/nucleus-toggle.js`
- `src/main.js`
- `style.css`
- `index.html`

## Verificacion

Ejecutar:

```powershell
npm run build
node --check server\aester\performance.js
node --check server\aester\tools.js
node --check server\aester\core.js
node --check src\components\chat.js
node --check src\components\nucleus-toggle.js
```

Revisar:

- `http://localhost:8001/`
- `http://localhost:9999/api/status`
