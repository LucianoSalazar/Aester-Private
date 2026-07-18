# Aester Presence — informe maestro final

Fecha de cierre: 2026-07-14. Proyecto intervenido exclusivamente:
`D:\Aester\Aester_Activo`.

## Resumen ejecutivo

Presence quedó convertido en una interfaz de voz residente para el mismo núcleo de Aester, con hotword local
cerrado, conversación continua opt-in, controles explícitos, idempotencia de acciones, métricas sin contenido,
watchdog con propiedad/cooldown y prueba ambiental real de dos horas.

No se declara éxito total de Google Workspace: los grants OAuth actuales están inválidos, vencidos o revocados;
Gmail no tiene lectura limitada y Docs/Drive no tienen limpieza. Clima, Spotify, YouTube, notas/calendario local,
archivos seguros, backend, frontend, n8n, Ollama, STT, TTS y ciclo de vida sí tienen evidencia real.

## Causas reales

### Escucha permanente

El fallback de hotword usaba Faster Whisper libre en reposo y la conversación continua se activaba por defecto.
Eso permitía transcribir audio ambiental sin una activación válida. El primer ensayo de 15 minutos confirmó el
fallo: 3 falsos positivos, 2 transcripciones y 2 respuestas.

Solución: Vosk local con gramática `ester/[unk]`, sólo resultado final exacto, confianza mínima 0,995, duración
250–850 ms, máquina de estados única y continuo apagado. El ensayo corregido de 15 minutos y el final de 2 horas
tuvieron cero activaciones y cero transcripciones.

### Lentitud

Los costes dominantes medidos eran STT frío (19,8 s), Ollama SMART 3B (hasta 28,2 s), espera de silencio (9,8 s)
y Edge TTS fallido (15,9 s). Presence además no enviaba la señal de ruta de voz rápida.

Solución: inventario PyAudio cacheado, silencio sin voz de 3 s, final de frase de 850 ms, Whisper `base` CPU/int8
con beam 1 en Presence, sesión HTTP reutilizada, `voiceMode:true`, brain FAST central 1.5B y SAPI local con WAV
temporal eliminado.

### Falta de herramientas

Presence parecía un asistente limitado porque el ciclo de voz no conservaba metadatos de ruta y varias funciones
centrales son parciales o sólo UI. No se resolvía creando un segundo catálogo: UI y Presence ya convergían en
`/api/chat` y `handleAesterChat`.

Solución: `turn_id/request_id`, metadatos seguros del router, memoria sólo central y matriz que distingue
herramientas centrales, módulos UI, credenciales y nodos faltantes. Las acciones con efecto siguen en
`/api/actions`, con replay idempotente y conflicto 409.

## Arquitectura comprobada

| Capa | Implementación real |
|---|---|
| Frontend | Vite en `127.0.0.1:8001`; REST `/api/chat` y SSE central. |
| Backend | Node/Express en `127.0.0.1:9999`; `server/index.js`. |
| Presence | Python/PySide6, QPainter, bandeja, dos hotkeys y tarea programada. |
| Captura | PyAudio local, one-shot por orden, sin audio continuo en red. |
| Hotword | Vosk español, gramática cerrada; openWakeWord sólo si hay modelo personalizado. |
| STT | Faster Whisper `base`, CPU/int8; Vosk no hace STT libre. |
| TTS Presence | SAPI local; WAV temporal eliminado tras reproducción. |
| Ollama | Router central FAST/SMART; Presence solicita FAST sin cambiar modelos. |
| Clasificador | Núcleo central de Aester; sólo ciclo de vida Presence se resuelve localmente. |
| Herramientas | Registro central permitido; no existe `presence/tool_registry.py`. |
| Memoria | `data/aester/memory/conversation_recent.json`; Presence conserva sólo diagnóstico de sesión. |
| n8n | Tres workflows activos; Action API, Google bridge y web search. |
| Watchdog | Salud HTTP, propiedad por comando/cwd/puerto, turno ocupado, lock, backoff y cooldown. |
| Orion | Existe como toolkit diagnóstico preexistente; no forma parte de la ruta runtime de Presence. |

## Latencia antes/después

| Etapa | Antes | Después | Cambio |
|---|---:|---:|---:|
| VAD/silencio sin voz, promedio | 9.816,4 ms | 3.343,9 ms | 65,9% mejor |
| STT total, promedio | 7.804,1 ms | 5.128,9 ms | 34,3% mejor |
| STT frío | 19.773,6 ms | 12.949,2 ms | 34,5% mejor |
| STT caliente | 1.819,3 ms | 1.218,7 ms | 33,0% mejor |
| Backend conversación, promedio | 9.082,8 ms | 6.671,3 ms | 26,6% mejor |
| Backend conversación, mediana final | — | 142,5 ms | incluye fallbacks honestos |
| Backend conversación, P95 final | — | 24.475,2 ms | incluye timeout/cooldown Ollama |
| Acción local dry-run, promedio | 35,3 ms | 70,2 ms | 98,6% peor, aún <0,1 s |
| Acción n8n dry-run, promedio | 150,8 ms | 336,8 ms | 123,4% peor, aún <0,4 s |
| TTS total | 15.944,3 ms, falló | 3.507,2 ms, 3/3 | 78,0% menor |
| Primer audio TTS | no disponible | 524,5 ms promedio; P95 590,3 ms | ahora medible |
| Hotword→STT→backend, promedio | 16.488,8 ms | 5.171,1 ms | 68,6% mejor |
| Hotword→STT→backend, mediana | 19.805,2 ms | 1.297,6 ms | 93,4% mejor |
| Hotword→STT→backend, P95 | 27.498,1 ms | 12.981,0 ms | 52,8% mejor |
| Primer token LLM | no expuesto | 0 / no disponible | no se falsifica con respuesta completa |

Fuentes: `runtime/presence_latency_baseline.json`, `runtime/presence_latency_after.json` y
`runtime/presence_latency_comparison.json`.

## Estados y controles de micrófono

Confirmados: `IDLE_HOTWORD`, `LISTENING_COMMAND`, `TRANSCRIBING`, `PROCESSING`, `EXECUTING_ACTION`, `SPEAKING`,
`CONTINUOUS_CONVERSATION`, `MIC_MUTED`, `ORB_HIDDEN` y `SHUTTING_DOWN`. El botón, bandeja, `Ctrl+Alt+A`,
`Ctrl+Alt+M` y comandos de ciclo de vida usan la misma máquina de estados. Dos retiradas dejaron 0 PID residual.

## Integraciones

| Integración | Prueba observable | Estado final | Pendiente/riesgo |
|---|---|---|---|
| Spotify | URI/aplicación y búsqueda abiertas | FUNCIONAL para abrir/buscar | autoplay/pausa no implementados |
| YouTube | URL de búsqueda abierta | FUNCIONAL para abrir/buscar | no clic ciego ni control de player |
| Clima | Open-Meteo real vía Action API, HTTP 200 | FUNCIONAL | no inventa datos ante fallo |
| Gmail | inventario y rama real | REQUIERE CREDENCIAL/NODO | no hay lectura; jamás se envió correo |
| Calendar Google | list/create llegaron a nodos; HTTP 503 estructurado | REQUIERE CREDENCIAL | renovar OAuth; no se creó evento |
| Docs Google | nodo create presente | REQUIERE CREDENCIAL/NODO | falta papelera; no se creó documento |
| Drive Google | búsqueda llegó al nodo | REQUIERE CREDENCIAL/NODO | falta eliminación; no se creó carpeta |
| Windows/archivos | Chrome, preview, carpeta/idempotencia, move dry-run | PARCIAL/FUNCIONAL acotado | volumen/procesos no son acciones centrales |

n8n quedó en `127.0.0.1`; el Action API sobrevive reinicio limpio. Se deshabilitó sólo el `Telegram Trigger` que
impedía activar todo el orquestador; el nodo de envío se conservó. El workflow no hace cumplir el secreto de
cabecera y no debe exponerse mediante túnel sin agregar esa autenticación.

## Watchdog y procesos

Prueba real `runtime/presence_watchdog_validation.json`:

- backend verificado por `server/index.js`, cwd del proyecto y propiedad del puerto 9999;
- PID 29660 terminado controladamente; puerto cerrado;
- una llamada de watchdog creó PID 18860, HTTP saludable y propiedad verificada;
- el mismo frontend PID 7916 siguió en 8001 y respondió HTTP;
- turno legítimamente ocupado aplazó el reinicio; 0 procesos ajenos terminados.

Puertos durante el soak final: 8001, 9999, 5678 y Ollama 11434 tuvieron 0 fallos en 180 sondeos.

## Estabilidad final de dos horas

`runtime/presence_final_soak_2h.json`:

| Métrica | Resultado |
|---|---:|
| Duración observada | 7.200,172 s |
| Muestras | 180/180 cada 40 s |
| Lag máximo de muestra | 0,015 s |
| RAM mínima / máxima / promedio | 220,969 / 548,387 / 527,019 MB |
| RAM primera / última | 220,969 / 543,742 MB |
| Pendiente RAM tras 10 min | 0,781 MB/h |
| CPU mínima / máxima / promedio | 0,0 / 25,9 / 3,196% |
| Ventanas hotword | 28.708 |
| Detecciones / activaciones no solicitadas | 0 / 0 |
| Transcripciones / respuestas / acciones | 0 / 0 / 0 |
| Errores de voz/hotword | 0 / 0 |
| Audio nuevo persistido | 0 archivos |
| Líneas de log con transcript libre | 0 |
| Fallos backend/frontend/n8n/Ollama | 0 / 0 / 0 / 0 |
| Acciones duplicadas | 0 |
| Reinicios durante soak | 0 |

El máximo de RAM refleja la carga real del modelo Vosk; no se oculta. La pendiente estabilizada no indica fuga
significativa bajo el umbral de 10 MB/h. No hubo wakewords intencionados durante el soak, por lo que “activaciones
perdidas” no se puede inferir allí; la validación positiva sintética separada aceptó 3/3 variantes y rechazó 3/3
negativos.

## Git, archivos y respaldos

Rama: `codex/aester-n8n-tool-routing`.

| Commit | Fase | Alcance principal |
|---|---|---|
| `3de1f21` | 0 | instrumentación, baseline y auditoría |
| `0aa6adb` | 1 | privacidad, hotword y máquina de estados |
| `5bb85bc` | 2 | micrófono, bandeja, hotkeys y retirada |
| `8d0ffb3` | 3 | audio/STT/TTS/transporte y comparación de latencia |
| `0c1e2fd` | 4 | núcleo único, memoria diagnóstica e idempotencia |
| `b95d850` | 5 | n8n, pruebas de integración y manejo de fallos |
| `1bf2a36` | 6 | matriz de capacidades y ciclos reversibles |
| `HEAD` | 7 | watchdog, soak 2 h, documentación y cierre |

Nuevos principales: instrumentación `presence/`, validadores `scripts/presence_*`, pruebas `tests/test_presence_*`,
matriz, este informe y evidencia JSON `runtime/presence_*`. Modificados principales: `aester_presence.py`, captura,
TTS, controlador de voz, hotword, watchdog y auditoría. Respaldos por fase están en `backups/presence/master_*`.
No se eliminó ningún archivo del proyecto ni se incluyeron cambios ajenos preexistentes.

## Pruebas y pendientes manuales

Automáticas: suite Presence completa, compilación Python, paridad UI/voz, idempotencia, controles, n8n, módulos,
watchdog y soak. Reales: micrófono ambiental, hotword sintético positivo, Spotify, YouTube, Open-Meteo, Chrome,
notas/eventos temporales, carpeta temporal, backend terminado/recuperado y puertos HTTP.

Resultado de cierre: 57/57 pruebas Python Presence, 3/3 suites Node relevantes y build Vite aprobado. Avisos no
bloqueantes: `audioop` será retirado en Python 3.13 y Vite conserva tres scripts GSAP clásicos sin empaquetar.

Pendientes manuales inevitables:

1. renovar OAuth de Gmail, Calendar, Docs y Drive en n8n;
2. añadir lectura Gmail y papelera/eliminación Docs/Drive antes de sus pruebas completas;
3. pulsar físicamente ambos hotkeys y decir “Aester” en la voz/habitación habitual;
4. no habilitar envío de Gmail sin una autorización explícita separada;
5. autenticar los webhooks antes de volver a publicar n8n mediante Cloudflare.
