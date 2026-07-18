# Configuracion final de los cerebros Ollama

Fecha: 2026-07-11

## Seleccion aplicada

FAST seleccionado: `qwen2.5:1.5b`

Motivo: fue el candidato mas rapido y liviano que mantuvo estabilidad. Con salida estructurada obtuvo 8/8 JSON sintacticamente validos; la capa determinista `fast_decision.js` normaliza semantica y parametros antes de cualquier herramienta, con 8/8 casos finales.

SMART seleccionado: `qwen2.5:3b`

Motivo: obtuvo la mejor calidad, honestidad y continuidad de los candidatos viables. Con el prompt final acotado cumple el techo de 30 s en flujo real y no expone thinking.

FAST fallback: `aester-fast:latest`

SMART fallback: `qwen2.5:1.5b`

## Variables efectivas

```env
AESTER_FAST_MODEL=qwen2.5:1.5b
AESTER_FAST_FALLBACK_MODEL=aester-fast:latest
AESTER_SMART_MODEL=qwen2.5:3b
AESTER_SMART_FALLBACK_MODEL=qwen2.5:1.5b

AESTER_FAST_TIMEOUT_MS=12000
AESTER_SMART_TIMEOUT_MS=30000
AESTER_OLLAMA_MAX_ATTEMPTS=2

AESTER_FAST_KEEP_ALIVE=30m
AESTER_SMART_KEEP_ALIVE=8m
AESTER_CHAT_STABILIZATION_MODE=false

AESTER_OLLAMA_NUM_CTX=2048
AESTER_OLLAMA_NUM_PREDICT=220
AESTER_OLLAMA_FIRST_TOKEN_TIMEOUT_MS=5000
AESTER_SMART_PROMPT_MAX_CHARS=800
```

Estas variables quedaron aplicadas en `.env` y documentadas sin secretos en `.env.example`.

## Parametros FAST

| Parametro | Valor configurado | Valor efectivo en ruta breve |
|---|---:|---:|
| temperature | 0.1 | 0.1 |
| top_p | 0.8 | 0.8 |
| top_k | 20 | 20 |
| repeat_penalty | 1.05 | 1.05 |
| num_ctx | 2048 | maximo 512 en perfil FAST |
| num_predict | 160 | maximo 60 en perfil FAST |
| seed | 42 | 42 |
| num_thread | 10 | 10 |
| think | false | false |
| stream | true | true |
| keep_alive | 30m | 30m mientras siga siendo el modelo activo |
| timeout | 12.000 ms | 12.000 ms por intento |

## Parametros SMART

| Parametro | Valor |
|---|---:|
| temperature | 0.55 |
| top_p | 0.9 |
| top_k | 40 |
| repeat_penalty | 1.1 |
| num_ctx | 2048 |
| num_predict | 160 |
| seed | 42 |
| num_thread | 10 |
| think | false |
| stream | true |
| keep_alive | 8m |
| timeout | 30.000 ms por intento |

## Contexto

- System cotidiano: maximo 800 caracteres, con identidad, honestidad, tono, capacidades y tratamiento de premisas absurdas.
- Historial: un turno completo reciente, como maximo dos mensajes de 100 caracteres por rol.
- Mensajes internos, logs, errores y thinking no se agregan al historial.
- Memoria profunda y contexto web solo se amplian en rutas que lo requieren.
- Roles enviados: `system`, historial `user`/`assistant` y mensaje `user` actual.

El limite corto es deliberado: en este CPU, 474 tokens de entrada hicieron que Qwen 3B superara 40 s; el prompt final de prueba quedo cerca de 132 tokens en carga moderada y mantuvo todas las respuestas bajo 30 s.

## Router y JSON FAST

- Herramientas y ordenes se detectan primero por reglas deterministas.
- `fast_decision.js` produce el contrato estricto `{ intent, action, parameters, requires_confirmation }`.
- La salida se serializa con `JSON.stringify`, sin markdown ni texto adicional.
- Emociones, redaccion, explicaciones, preguntas abiertas y continuidad se fuerzan a SMART.
- Un guard adicional evita que las palabras `reportaje` y `tiempo` conviertan una conversacion de planificacion en herramienta.
- El modo de estabilizacion quedo desactivado porque anulaba el router FAST/SMART.

## Fallbacks y memoria

Se permiten como maximo dos intentos: principal y fallback. Se activa fallback por modelo ausente, timeout, error de red/Ollama/stream o respuesta vacia. No se activa por estilo.

Antes de cambiar de modelo, el cliente consulta `/api/ps` y descarga cualquier modelo distinto mediante `keep_alive: 0`. Esto evita que FAST y SMART queden residentes simultaneamente. La prueba final dejo solo un modelo de 2,1 GB cargado.

## Evidencia final

- Orden YouTube: ruta `open_youtube`, FAST, `qwen2.5:1.5b`, decision en 169 ms sin ejecutar la aplicacion.
- Orden Spotify: ruta `open_spotify`, FAST, `qwen2.5:1.5b`, 162 ms.
- Pregunta emocional sobre musica: ruta chat, SMART, `qwen2.5:3b`, 73 ms de decision.
- Conversacion real: SMART `qwen2.5:3b`, sin fallback, 23,93 s en frio, un solo modelo cargado.
- Fallback por modelo inexistente: `qwen2.5:1.5b`, `fallback_used=true`, 3,37 s.
- Carga FAST: 10/10, media 1,74 s, maximo 3,43 s, cero errores/thinking.
- Carga SMART: 5/5, media 16,56 s, maximo 21,53 s, cero errores/thinking.
- Guard de continuidad: 4/4; benchmark directo de tres turnos conserva el hilo.
- Build Vite: correcto.
- Regresiones de conversacion/cerebro: 7/8 archivos correctos; queda una falla previa de aleatoriedad en `affectionate_natural_tone.test.js`, no relacionada con Ollama.

## Estado final

No se modificaron interfaz, intro, avatar, animaciones, voz, workflows n8n, credenciales, integraciones externas, acciones locales, archivos personales ni backups protegidos. No se hizo merge.
