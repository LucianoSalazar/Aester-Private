# Diagnóstico de Aester Presence

Fecha: 2026-07-12  
Proyecto auditado: `D:\Aester\Aester_Activo`

## Límites confirmados

- La interfaz principal se sirve con Vite en el puerto **8001** (`package.json`).
- La API local usa el puerto **9999** (`server/index.js` y `desktop_app/main.py`).
- Presence abre exclusivamente `http://127.0.0.1:8001`; el 9999 se reserva para API.
- No se modifican Ollama/Modelfiles, n8n ni el diseño de la interfaz principal.
- El directorio limpio `C:\Users\salaz\OneDrive\Desktop\Aester-Jarvis-UI-CLEAN-ORIGINAL` no se modifica.

## Arranque existente

- El desarrollo se inicia con `npm run dev`, que combina la API Node y Vite en 8001.
- También existen `start_aester.ps1`, `start_aester.bat` y scripts de arranque total.
- Al auditar no existía una tarea programada llamada `Aester Presence`.
- La Fase 1 agrega un launcher independiente y un instalador de Task Scheduler que usa
  `pythonw.exe`, `MultipleInstances IgnoreNew` y un mutex nombrado. Los procesos hijos se
  crean con `CREATE_NO_WINDOW`.

## STT y TTS existentes

- `desktop_app/voice/audio_capture.py`: captura PCM local con PyAudio.
- `desktop_app/voice/stt_provider.py`: `STTProvider`, con Faster Whisper local como opción
  principal y Vosk local como alternativa. Expone transcripción desde archivo/bytes/chunks.
- `desktop_app/voice/voice_engine.py`: `NativeVoiceEngine` coordina captura, STT, llamada a
  `/api/chat`, TTS y modo `conversation_loop`.
- `desktop_app/voice/tts_provider.py`: TTS y reproducción; Presence reutilizará esta clase y
  su señal de actividad, sin enviar audio de hotword a la nube.
- `desktop_app/voice/voice_bridge.py`: puente Qt usado por la app principal para invocar el
  motor de voz. Presence reutilizará el motor directamente, sin crear QWebEngineView.

## AvatarPresence v2

- Estados detectados en `src/ui/avatar/avatarStates.js`: `normal`, `escucha`, `pensando`,
  `hablando`, `alegre`, `tarot`, `gym`, `periodista`, `psicologo`, `durmiendo`,
  `suspirando` y `astera`.
- Assets reales detectados: WebP bajo `assets/aester/` y `assets/avatars/`.
- No existen SVG propios de AvatarPresence v2 en el proyecto; los únicos SVG hallados están
  dentro de un perfil temporal de una extensión de Chrome y no pertenecen a Aester.
- Ajuste conservador: el residente representa los seis estados solicitados con QPainter y
  una paleta derivada de los estados de AvatarPresence, sin copiar recursos de terceros y
  sin usar WebEngine.

## Hotword local

- Se instaló y se integra `openwakeword==0.6.0` como proveedor preferente cuando existe
  `presence/models/aester.onnx` (o la ruta indicada por `AESTER_HOTWORD_MODEL`).
- El repositorio no traía un modelo personalizado “Aester”. Mientras no exista ese modelo,
  se usa el STT local ya instalado como detector de respaldo; acepta las transcripciones
  `Aester`, `Aster`, `Ester` y `Hester`. Ningún frame de hotword se envía a servicios externos.
- El botón del orbe y Ctrl+Alt+A son vías independientes y permanecen disponibles siempre.
- Prueba local adicional: Windows SAPI generó un WAV local pronunciando “Aester”; Faster
  Whisper lo transcribió como `Aester.` y el detector acertó **1/1 (100%)**. Esta cifra es
  una comprobación sintética de integración, no una estimación de precisión en sala real.

## Conversación continua

- Presence habilita el `conversation_loop` ya implementado por `NativeVoiceEngine`; el
  timeout de silencio se configura con `AESTER_PRESENCE_SILENCE_TIMEOUT_MS` (2200 ms por
  defecto) y puede deshabilitarse con `AESTER_PRESENCE_CONTINUOUS=0`.
- `is_speaking` y `microphone_active` bloquean el bucle del hotword mientras TTS o STT usan
  audio. La memoria conversacional real sigue perteneciendo al backend existente; Presence
  conserva además un espejo local acotado de la sesión para diagnóstico, sin tocar el cerebro.

## Recuperación y permanencia

- El watchdog comprueba el puerto API 9999 cada 30 segundos, aplica backoff exponencial de
  2 a 60 segundos y limita por defecto a 5 reintentos consecutivos. Nunca prueba ni reinicia
  el puerto de interfaz 8001 como si fuera el backend.
- La comprobación exige además respuesta HTTP de `/api/status`. Un proceso sólo se termina
  para reinicio si su comando contiene `server/index.js`, escucha en 9999 y su directorio de
  trabajo coincide exactamente con este proyecto; procesos no verificados se dejan intactos.
- La prueba de permanencia guarda sus métricas de CPU/RAM y duración en
  `runtime/presence_soak_report.json`.
- Corrida final real: **7200,0 s observados**, 180 muestras cada 30 s, RAM del árbol de
  proceso 11,535–63,766 MB (promedio 32,291 MB) y CPU 0,463% promedio / 1,0% máximo.
  La RAM final fue 11,852 MB frente a 63,570 MB inicial, sin crecimiento indicativo de fuga.
- Prueba real de recuperación: se detuvo únicamente el backend Aester verificado con PID
  23420; el watchdog lo relanzó como PID 29660, `/api/status` volvió a HTTP 200 y la UI en
  8001 permaneció HTTP 200 durante todo el reinicio.

## Estado inicial del repositorio

- La rama ya contenía numerosos cambios modificados y archivos sin seguimiento ajenos a
  Presence. Cada fase se confirma con rutas explícitas para no incorporarlos ni revertirlos.
