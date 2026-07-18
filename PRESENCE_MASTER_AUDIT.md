# Auditoría maestra de Aester Presence — línea base

Fecha: 2026-07-13
Proyecto exclusivo: `D:\Aester\Aester_Activo`
Rama: `codex/aester-n8n-tool-routing`

## Estado inicial real

- Los seis commits iniciales de Presence existen (`a502c22` a `822027c`) y sus archivos están presentes.
- El repositorio contenía numerosos cambios modificados y archivos sin seguimiento ajenos. No se limpian ni se incluyen.
- Puertos al comenzar: frontend 8001 **caído**; backend 9999 HTTP 200; n8n 5678 HTTP 200;
  Ollama 11434 HTTP 200.
- Procesos relevantes: un backend Node (`server/index.js`), un n8n con su task runner, un Ollama y una
  instancia de Presence por `pythonw.exe`. No había duplicados de Presence ni del backend.
- La tarea `Aester Presence` existía, estaba habilitada y ejecutaba el launcher oficial con `pythonw.exe`.
- La instancia de Presence se detuvo de forma segura durante la reparación porque estaba transcribiendo audio
  ambiental en espera. La tarea programada quedó habilitada.

## Arquitectura confirmada

- Frontend: Vite en 8001 (`package.json`, script `dev`); chat REST + SSE en
  `src/components/chat.js:390-502, 832-872`.
- Backend: Express en 9999 (`server/index.js:78-96`), una sola API principal.
- Núcleo: `server/routes/chat.js:141-225` llama a `handleAesterChat` de `server/aester/core.js`.
- Clasificación y herramientas: `server/aester/core.js`, `actions/chat_action_intent.js`,
  `actions/action_router.js` y `actions/tool_registry.js`.
- Memoria: `server/aester/memory.js`; SMART usa sólo el último turno en `core.js:1196-1197` y el contexto se recorta.
- STT: Faster Whisper `base`, CPU/int8, modelo local; Vosk local disponible como fallback.
- Captura: PyAudio, RMS 450 y silencio por chunks (`desktop_app/voice/audio_capture.py:86-160`).
- TTS activo: Edge TTS, voz `es-UY-MateoNeural`; genera MP3 y luego reproduce con MediaPlayer.
- Presence: `aester_presence.py` + módulos `presence/*`; usa el mismo `/api/chat` en
  `desktop_app/voice/voice_engine.py:268-279`.
- n8n: workflow activo `Aester Main Orchestrator`, 55 nodos, webhook POST `/webhook/aester-action`;
  acepta `parameters`, `params` o `payload`. El bridge Google también está activo con 26 nodos.
- Watchdog: salud HTTP `/api/status`, validación de proceso/proyecto y reinicio acotado.
- Orion existe en código y además había un widget Orion separado en ejecución; no forma parte del ciclo de voz.

## Hipótesis obligatorias

| Hipótesis | Resultado | Evidencia |
|---|---|---|
| El silencio espera demasiado | **CONFIRMADA** | `.env` usa 2400 ms y Presence lo sobrescribe a 2200 ms (`voice_controller.py:49-56`). |
| Faster Whisper es inadecuado para el hardware | **AMBIGUA** | `base` CPU/int8 es razonable, pero los clips tardaron 1,5–19,8 s. Se separará del hotword antes de juzgar el modelo de órdenes. |
| Presence espera respuesta completa antes de TTS | **CONFIRMADA** | `_send_to_chat` bloquea en `voice_engine.py:215-229`; el frontend sí recibe tokens por SSE. |
| Presence envía más contexto que la UI | **DESCARTADA** | Envía sólo `message` y `source`; el contexto se arma en el núcleo común. |
| Hay delays visuales artificiales | **DESCARTADA** | Los timers del orbe sólo animan; no bloquean captura/chat/TTS. |
| Watchdog puede duplicar procesos/solicitudes | **AMBIGUA** | Protege PID/puerto, pero aún no conoce turnos largos en curso. |
| Presence no consume streaming | **CONFIRMADA** | Usa POST bloqueante; UI usa `/api/events` SSE. |
| Presence tiene clasificador reducido propio | **DESCARTADA** | Toda orden llega a `handleAesterChat`. |
| Presence evita el registro central de acciones | **DESCARTADA** | `/api/chat` usa `executeAction` central (`core.js:638-686`). |
| Presence no llega a n8n | **DESCARTADA** | Tres dry-runs reales respondieron 200; contrato actual normaliza `params/parameters`. |
| Conversación continua no se desactiva | **CONFIRMADA** | Default `AESTER_PRESENCE_CONTINUOUS=1`, sin timeout global (`voice_controller.py:46-61`). |
| Micrófono sigue activo durante TTS | **CONFIRMADA (carrera)** | STT de orden es secuencial, pero el hilo de hotword puede estar capturando cuando comienza TTS. |
| Aester puede transcribirse a sí misma | **AMBIGUA, riesgo alto** | El gate se evalúa antes de cada ventana, no cancela una ventana ya iniciada. |
| Hotword/STT activos en estados incorrectos | **CONFIRMADA** | `_local_stt_loop` captura y ejecuta Faster Whisper en espera (`hotword.py:131-147`). |
| Un turno puede enviarse dos veces | **AMBIGUA** | El worker rechaza activación concurrente, pero `/api/chat` no recibe `turn_id`; acciones tienen idempotencia sólo si llega `request_id`. |
| Frontend y Presence usan núcleos distintos | **DESCARTADA** | Ambos llegan a POST `/api/chat`; la diferencia es que UI consume SSE y Presence no. |
| Hay procesos duplicados compitiendo | **DESCARTADA** | Un Presence, un backend y un Ollama; los procesos n8n corresponden a runner/árbol normal. |
| TTS activo introduce espera | **CONFIRMADA** | Edge TTS falló después de 15.944 ms en la prueba real. |
| Presence envía historial excesivo | **DESCARTADA** | No envía historial; el backend limita SMART a un turno y recorta memoria. |
| Fallbacks provocan reintentos silenciosos | **AMBIGUA** | Ollama permite dos intentos; las consultas OLLAMA variaron entre 7,5 y 26,9 s. Requiere telemetría posterior. |

## Línea base antes de optimizar

Archivo: `runtime/presence_latency_baseline.json`. No contiene transcripciones, audio ni secretos.

| Grupo | Pruebas | Éxitos | Promedio | Mediana | P95 |
|---|---:|---:|---:|---:|---:|
| Conversación | 5 | 5 | 9.082,8 ms | 7.546,0 ms | 26.859,4 ms |
| Acciones locales dry-run | 3 | 2 | 35,3 ms | 28,3 ms | 49,8 ms |
| Acciones n8n dry-run | 3 | 3 | 150,8 ms | 155,0 ms | 157,3 ms |
| Hotword sintético local → STT → backend | 3 | 2 | 16.488,8 ms | 19.805,2 ms | 27.498,1 ms |
| Silencio real | 1 | 1 | 9.816,4 ms | 9.816,4 ms | 9.816,4 ms |
| Edge TTS | 1 | 0 | 15.944,3 ms | 15.944,3 ms | 15.944,3 ms |

La acción local fallida fue un dry-run de carpeta fuera de las rutas permitidas: el rechazo 400 demuestra que
la barrera de rutas funciona. El tercer ciclo hotword sí detectó “Aester” y recibió HTTP 200, pero la respuesta
del backend fue clasificada como fallo por su payload; se conserva como resultado real.

## Causas preliminares demostradas

1. **Escucha permanente:** hotword sin modelo personalizado cae a Faster Whisper completo y la conversación
   continua se activa por defecto. El log existente contiene transcripciones ambientales reales sin activación.
2. **Lentitud:** el coste dominante depende del turno: STT inicial hasta 19,8 s, Ollama hasta 26,9 s y TTS fallido
   15,9 s. La espera de silencio configurada en 2,2–2,4 s también es superior al objetivo.
3. **Herramientas:** Presence sí llega al núcleo central. La inconsistencia percibida se relaciona con el ciclo de
   voz, la latencia y fallos de TTS; no con un registro de herramientas paralelo.

## Fase 1 — máquina de estados y privacidad

- Se añadió una única `PresenceStateMachine` con estados explícitos para inicio, hotword en reposo, captura,
  transcripción, procesamiento, acción, TTS, conversación continua, mute, orbe oculto y apagado.
- Sólo `IDLE_HOTWORD` permite hotword. Captura, STT, backend y TTS cierran esa puerta; mute cancela el worker.
- Conversación continua queda apagada por defecto y nunca usa el loop infinito del motor. Cada turno es one-shot;
  sus límites son 850 ms de silencio, 14 s para una orden, 9 s para follow-up, 25 s de inactividad continua y
  550 ms de cooldown tras TTS.
- Un transcript vacío se resuelve localmente y no se envía a `/api/chat`.
- El fallback anterior de Faster Whisper permanente fue eliminado. El reposo usa Vosk local con gramática cerrada,
  sólo resultados finales, una única palabra `ester`, confianza mínima 0,995 y duración acústica 250–850 ms.
  No registra hipótesis ni contenido y nunca llama STT libre.

### Ensayo ambiental real y corrección

El primer ensayo de 900 s **falló** y se conserva en
`runtime/presence_privacy_15m_failed_before_fix.json`: Vosk aceptaba hipótesis parciales; produjo 3 falsos
positivos, 2 transcripciones y 2 respuestas. No se maquilló como aprobado.

Tras exigir resultado final y confianza/duración verificables:

- control de 120 s: 474 ventanas, 1 colisión descartada, 0 activaciones/transcripciones/respuestas;
- ensayo final de 900 s: 3.558 ventanas, 3 colisiones descartadas, **0 activaciones no solicitadas,
  0 transcripciones libres, 0 respuestas, 0 errores y 0 líneas de log con texto**;
- audio persistido: 0; contenido de transcript persistido por la prueba: 0;
- CPU promedio 5,193%, máximo de arranque 107,8%; RAM promedio 512,671 MB, máximo 540,641 MB.

La RAM del modelo Vosk es alta y queda como objetivo explícito de optimización, no como resultado omitido.
La validación positiva sintética local (`runtime/presence_hotword_validation.json`) aceptó 3/3 variantes de
Aester y rechazó 3/3 negativos, incluida la colisión fonética “quiero hacer esto”. La suite completa cerró con
27 pruebas aprobadas.

## Fase 2 — controles y comandos de ciclo de vida

- El orbe conserva PySide6/QPainter y suma un botón de micrófono con estado visible, tooltip y estilos separados
  para hotword, escucha, procesamiento, TTS, continuo, mute y error. La captura visual está en
  `runtime/presence_orb_phase2.png`.
- `Ctrl+Alt+A` se mantiene para una orden; `Ctrl+Alt+M` usa otro ID de `RegisterHotKey` y alterna mute. No se
  instalan hooks globales ni se duplican IDs.
- La bandeja ya no posee booleanos propios: mostrar/ocultar, hotword, mute, conversación continua, estado,
  apertura de UI, borrado de métricas y cierre leen/escriben `PresenceStateMachine`.
- “silencio”, “deja de escuchar”, “apaga el micrófono”, “escóndete”, “vuelve”, “abre Aester”, “puedes
  retirarte” y “retírate” se clasifican localmente como comandos exclusivos del proceso Presence. El resto sigue
  por el motor oficial y `/api/chat`; no se creó un clasificador paralelo de herramientas.
- Desactivar autoarranque exige un diálogo `Yes/No`. Retirarse no llama Task Scheduler.

Validación real `runtime/presence_controls_validation.json`:

- dos lanzamientos completos con `--skip-services` se retiraron limpiamente, ambos con exit code 0;
- 0 PID de Presence residual después de cada cierre;
- reapertura manual posterior aprobada;
- `Ctrl+Alt+A` y `Ctrl+Alt+M` registrados por Windows en ambos lanzamientos;
- transición `SHUTTING_DOWN` observada;
- tarea `Aester Presence` habilitada y XML SHA-256 idéntico antes/después.

Pruebas: 34 aprobadas. Queda pendiente sólo la pulsación física del usuario sobre los atajos; el registro real de
Windows, el clic Qt sobre el botón y todas las rutas de comando sí fueron automatizados.

## Fase 3 — latencia medida y optimización

Cambios justificados por la línea base:

- el inventario PyAudio se conserva 60 s y se reutiliza entre `get_status` y captura;
- ausencia de voz termina a los 3 s, mientras una frase iniciada conserva 850 ms de silencio final;
- Faster Whisper sigue usando el mismo modelo `base` CPU/int8, pero Presence usa beam 1; el modelo ya se
  precargaba y no se añadió una segunda instancia;
- el transporte reutiliza una única `requests.Session`;
- Presence envía `voiceMode:true` y `brainMode:"fast"` al router central. No cambia modelos: permite que la ruta
  de voz use el FAST ya configurado (`qwen2.5:1.5b`) en vez del SMART 3B;
- Edge TTS falló por SSL/conectividad. Presence usa TTS local de Windows, genera WAV temporal sólo durante el
  turno, lo elimina y mide el primer despacho real al reproductor.

Comparación reproducible: `runtime/presence_latency_comparison.json`.

| Etapa | Antes promedio | Después promedio | Mejora |
|---|---:|---:|---:|
| Silencio/VAD sin voz | 9.816,4 ms | 3.343,9 ms | 65,9% |
| STT total | 7.804,1 ms | 5.128,9 ms | 34,3% |
| STT frío | 19.773,6 ms | 12.949,2 ms | 34,5% |
| STT caliente | 1.819,3 ms | 1.218,7 ms | 33,0% |
| Conversación backend | 9.082,8 ms | 6.671,3 ms | 26,6% |
| TTS total actual | 15.944,3 ms (falló) | 3.507,2 ms (3/3) | 78,0% |
| Hotword→STT→backend | 16.488,8 ms | 5.171,1 ms | 68,6% |

Primer audio TTS local: promedio 524,5 ms, mediana 510,0 ms, P95 590,3 ms. Edge no produjo audio en la línea
base, así que no se inventa un porcentaje “antes” para ese campo. El inventario real de dispositivos pasó de
78,614 ms a 0,026 ms en caché (99,97%).

Límites observados:

- una llamada SMART real con 3B tardó 28.158,5 ms; la misma pregunta por el router FAST central tardó
  8.277,3 ms con 1.5B (70,6% menos);
- la batería final tuvo dos respuestas fallback por timeout/cooldown de Ollama. Permanecen dentro de promedios y
  éxitos; no se presentan como respuestas conversacionales correctas;
- acciones locales dry-run (70,2 ms) y n8n dry-run (336,8 ms) fueron más lentas que antes (35,3/150,8 ms),
  aunque siguieron por debajo de 0,4 s. No se atribuye mejora donde no la hubo;
- no se implementó TTS por token: `/api/chat` genera el `runId` dentro de la petición y sólo lo entrega al final.
  Alterar ahora la ruta backend, que contiene cambios ajenos sin commit, habría mezclado trabajo no autorizado.

Pruebas Python Presence + pipeline STT: 38 aprobadas.

## Fase 4 — núcleo único, contexto e idempotencia

- Web UI y Presence publican en el mismo endpoint `/api/chat`, que invoca el mismo `handleAesterChat` central.
- Presence sólo conserva diagnóstico de sesión (`session_id`, contador y turno pendiente). No guarda mensajes ni
  respuestas, no posee memoria conversacional, registro de herramientas ni catálogo de acciones paralelos.
- Cada turno de voz genera un `turn_id` y lo envía también como `request_id`. El log estructurado conserva sólo
  metadatos seguros de ruta, acción, modelo, proveedor y estado HTTP; nunca texto de usuario o respuesta.
- `first_token` ya no se falsifica al recibir la respuesta completa. Mientras el endpoint central no exponga ese
  evento, la métrica queda honestamente en cero.
- La clase de intención observada por Presence se deriva únicamente de metadatos devueltos por el router central.

Validación real `runtime/presence_core_validation.json`:

- el mismo mensaje seguro enviado por UI y por Presence produjo HTTP 200, ruta `music_platform_choice`, misma
  acción y respuesta funcional idéntica;
- ambos turnos aparecieron como dos IDs nuevos en la única memoria central, incluso con su ventana rotativa llena;
- el `turn_id` de Presence llegó al backend y fue devuelto en los metadatos instrumentados;
- una acción central `create_folder` con el mismo `request_id` se ejecutó una vez y la segunda petición fue replay
  idempotente; reutilizar ese ID con parámetros distintos devolvió HTTP 409 `idempotency_conflict`;
- la carpeta temporal permitida se eliminó y el intento conflictivo nunca creó otra carpeta.

Límite explícito: `/api/chat` recibe pero hoy no consume `request_id`; la garantía efectiva contra efectos dobles
está en `/api/actions`, donde viven las acciones con efecto. No se alteraron los archivos backend con cambios
preexistentes para ocultar esta diferencia. Pruebas específicas de la fase: 12 aprobadas.

## Fase 5 — n8n e integraciones reales

Se exportaron los cinco workflows y se respaldaron antes de modificar el estado externo. Inventario real:

- `Aester Main Orchestrator`: activo, 55 nodos, webhook POST `aester-action`;
- `Aester Google Workspace Cloud Bridge`: activo, 26 nodos, webhook POST
  `aester-google-workspace-cloud-bridge` y cuatro tipos de credencial OAuth referenciados;
- `Aester Web Search`: activo, webhook POST `aester` y proveedor Tavily;
- el orquestador Antigravity duplicado está archivado e inactivo; no hay rutas webhook activas duplicadas.

### Fallos encontrados y reparación

1. Los 11 nodos Google/Gmail detenían la ejecución al fallar OAuth y devolvían HTTP 200 vacío. Se configuraron
   para continuar hacia 10 normalizadores con error seguro `UPSTREAM_AUTH_OR_PROVIDER_ERROR`; el orquestador
   principal ahora traduce ese fallo a HTTP 503 JSON, sin exponer tokens ni mensajes del proveedor.
2. Un reinicio limpio no registraba `aester-action`: `Telegram Trigger` fallaba durante activación primero por TLS
   y luego por `Bad request`, abortando todo el workflow. Se conservó el nodo de envío y se deshabilitó únicamente
   el trigger entrante roto. Tras republicar y reiniciar, los tres webhooks quedaron registrados y los tres
   workflows activos.
3. n8n escuchaba en `::`. Se dejó `N8N_LISTEN_ADDRESS=127.0.0.1` a nivel de usuario. El túnel no privilegiado se
   cerró y la URL almacenada dejó de responder; otro proceso `cloudflared` elevado no pudo detenerse, pero no
   corresponde a la URL almacenada comprobada. El workflow no aplica el secreto de cabecera aunque existe en
   configuración, por lo que se documenta como límite y n8n queda local.

Los cambios externos son reproducibles con `scripts/repair_presence_n8n_phase5.py` y
`scripts/repair_presence_n8n_main_activation.py`; el export anterior está en
`backups/presence/master_20260714_010135/fase5/n8n_workflows_before_phase5.json`.

### Pruebas vivas seguras

`runtime/presence_integrations_validation.json` y `runtime/presence_n8n_phase5_repair.json` registran:

- Open-Meteo real por el orquestador: HTTP 200, payload actual presente, sin datos sintéticos;
- Spotify: aplicación/URI abierta con búsqueda real; YouTube: URL abierta con búsqueda real. Ninguna prueba
  afirma autoplay, API de reproducción, pausa o control multimedia local;
- Calendar hoy/mañana y búsqueda Drive: llegaron a los nodos reales, pero devolvieron el error OAuth seguro;
- Calendar crear/verificar/eliminar: creación HTTP 503, por lo que no hubo evento ni limpieza pendiente;
- Gmail: no se ejecutó borrador ni envío; el workflow no tiene lectura limitada;
- Docs: no se creó el documento, porque no existe nodo de eliminación o papelera;
- Drive: no se creó carpeta, porque tampoco existe eliminación o papelera.

Las ejecuciones n8n demuestran que los grants OAuth de Calendar y Drive están inválidos, vencidos o revocados.
No es posible reautorizarlos sin interacción del propietario. La misma limitación impide declarar Gmail, Docs,
Calendar y Drive funcionales; aparecerán como `REQUIERE CREDENCIAL` o `REQUIERE NODO N8N` en la matriz final.
La validación terminó sin residuos ni correos enviados, pero `phase_complete` queda deliberadamente `false`.

## Fase 6 — expansión controlada y matriz de capacidades

La matriz completa está en `PRESENCE_CAPABILITY_MATRIX.md`. Se clasifica la capacidad efectiva desde el núcleo
que usa Presence, no la mera presencia de un botón. No se añadieron acciones nuevas de Windows mientras Gmail,
Calendar, Docs y Drive siguen bloqueados por OAuth/nodos faltantes.

Validación real `runtime/presence_capability_validation.json`:

- nota local: crear, buscar, eliminar y confirmar ausencia, 4/4;
- evento local: crear, listar, eliminar y confirmar ausencia, 4/4;
- `list_folder_preview`: HTTP 200, cinco elementos devueltos sin registrar nombres;
- movimiento de archivo: dry-run HTTP 200 y ningún archivo movido;
- Chrome: abierto realmente contra el `/api/status` local;
- backend, n8n y Ollama: HTTP 200; frontend `127.0.0.1:8001`: no disponible;
- endpoints de acciones, voz, TTS, brain y módulos: HTTP 200;
- Windows respondió a batería, almacenamiento, red y conteo de procesos, pero esos datos no se expusieron como
  acciones centrales irrestrictas;
- TTS enumera cinco motores y STT nativo reporta Faster Whisper instalado.

El registro central habilitado conserva 11 acciones acotadas: búsquedas Spotify/YouTube, Word, carpetas y
movimientos protegidos. Papelera permanece deshabilitada; volumen, procesos, red y batería requieren una futura
acción local explícita. Notas y Calendar local son funcionales desde módulos REST/UI, pero se marcan `SÓLO UI`
porque el clasificador central todavía no los ofrece a Presence. Spotify/YouTube se separan honestamente entre
abrir/buscar (funcional) y autoplay/pausa/reanudación (parcial o no implementado).

## Fase 7 — watchdog, estabilidad y cierre

El watchdog ahora aplaza reinicios durante `LISTENING_COMMAND`, `TRANSCRIBING`, `PROCESSING`,
`EXECUTING_ACTION`, `SPEAKING` y conversación continua; usa lock no bloqueante y cooldown de 60 s tras una
recuperación. Conserva backoff y techo de reintentos.

Prueba destructiva controlada `runtime/presence_watchdog_validation.json`:

- el backend PID 29660 fue verificado por comando, cwd y puerto antes de terminarlo;
- el puerto 9999 cerró y una llamada del watchdog creó PID 18860, nuevamente verificado y HTTP saludable;
- el frontend mantuvo el mismo PID 7916 y HTTP 8001 durante todo el reinicio;
- un turno ocupado aplazó el reinicio; 0 procesos ajenos terminados.

Soak real `runtime/presence_final_soak_2h.json`:

- 7.200,172 s, 180/180 muestras cada 40 s, lag máximo 0,015 s;
- 28.708 ventanas de hotword, 0 detecciones, 0 activaciones no solicitadas, 0 STT libre, 0 respuestas y 0 acciones;
- 0 errores de voz/hotword, 0 archivos de audio nuevos y 0 líneas de debug con transcript;
- backend, frontend, n8n y Ollama: 0 fallos en 180 sondeos cada uno;
- RAM mínima 220,969 MB, máxima 548,387 MB, promedio 527,019 MB; primera 220,969 y última 543,742 MB;
- pendiente estabilizada después de 10 min: 0,781 MB/h, bajo el umbral de fuga de 10 MB/h;
- CPU mínima 0%, máxima 25,9%, promedio 3,196%; 0 acciones duplicadas y 0 reinicios durante el soak.

La carga inicial de Vosk explica el salto de RAM; no se presenta el mínimo de arranque como consumo estable. La
prueba impidió suspensión de Windows durante las dos horas. El informe consolidado está en
`PRESENCE_MASTER_FINAL_REPORT.md` y la prueba manual de cinco minutos en `PRESENCE_QUICK_GUIDE.md`.

Cierre de regresión: 57 pruebas Python Presence aprobadas, 3 suites Node relevantes aprobadas y build Vite
completado. Permanecen avisos no bloqueantes de `audioop` (deprecado para Python 3.13) y tres scripts GSAP clásicos
que Vite conserva sin empaquetar.
