# Auditoria del cerebro Ollama de Aester

Fecha: 2026-07-11

## Resumen ejecutivo

La arquitectura de doble cerebro ya existe y no necesita reconstruccion. El flujo principal esta en `server/aester/core.js`, la seleccion en `server/aester/brain/multi_brain.js`, la configuracion declarativa en `server/aester/config/models.json` y el cliente de Ollama en `server/aester/ollama.js`.

La auditoria encontro cuatro defectos que impiden considerar definitiva la configuracion actual:

1. `AESTER_CHAT_STABILIZATION_MODE=true` salta `selectBrain()` y envia toda conversacion al modelo por defecto, anulando FAST/SMART.
2. La clasificacion considera FAST cualquier mensaje corto sin interrogacion. Frases emocionales como "estoy cansado" pueden ir al cerebro rapido aunque requieren SMART.
3. La cadena declarativa de fallbacks existe, pero `AESTER_OLLAMA_MAX_ATTEMPTS=1` permite solo el modelo principal. Un timeout o respuesta vacia no llega realmente al segundo modelo.
4. El cliente envia solo `system` y el mensaje actual. El historial reciente no se estructura como mensajes `user`/`assistant`; depende de bloques de memoria resumidos y puede perder continuidad inmediata.

## Arquitectura actual

| Pregunta | Hallazgo | Estado |
|---|---|---|
| Donde se elige FAST/SMART | `classifyBrain()` y `selectBrain()` en `server/aester/brain/multi_brain.js` | Implementado, necesita ajuste |
| Endpoint Ollama | `POST http://<host>:<port>/api/chat` | Correcto |
| Estructura de mensajes | `system` opcional + un `user` actual | Incompleta para continuidad |
| Streaming | NDJSON por `ReadableStream`; callback incremental `onToken` | Correcto |
| Thinking | Payload fija `think:false`; thinking separado se ignora y contabiliza | Correcto para Qwen2.5; Qwen3 aun filtro razonamiento en contenido |
| Timeout | AbortController con timeout total por perfil | Correcto en mecanismo; valores actuales inconsistentes |
| Paralelismo | Una sola generacion activa; devuelve `busy` a la segunda | Protege RAM y evita cruces |
| Keep-alive | Un valor global `AESTER_OLLAMA_KEEP_ALIVE`, actualmente heredado como `5m` | No distingue FAST y SMART |
| Fallback | Construye candidatos instalados y evita duplicados | La politica de un intento lo inutiliza tras fallo del primario |
| Respuesta vacia | Se convierte en `empty_response` | Correcto |
| Loop | Maximo de candidatos y resolucion limitada a 6 pasos | No hay loop infinito observado |
| Mezcla de modelos | Una sola generacion por respuesta | No se mezclan textos |
| Herramienta vs conversacion | Router determinista ejecuta herramientas antes del LLM | Correcto; FAST funciona principalmente como cerebro de respuesta, no como clasificador JSON del router real |

## Ruta real de una solicitud

1. `server/routes/chat.js` entrega el mensaje a `handleAesterChat()`.
2. `server/aester/brain/router.js` clasifica rutas deterministas de herramientas, memoria y chat.
3. Herramientas reconocidas se ejecutan antes de Ollama.
4. Si el modo de estabilizacion esta activo, el flujo usa directamente `AESTER_DEFAULT_MODEL` y no selecciona FAST/SMART.
5. En el flujo normal, `selectBrain()` elige FAST o SMART y resuelve modelo instalado/fallback declarativo.
6. `core.js` construye memoria y system prompt.
7. `generateWithFallback()` arma candidatos, configura inferencia y llama `safeGenerate()`.
8. `safeGenerate()` envia `/api/chat`, limita una generacion, aborta por timeout, rechaza vacios y limpia estado en `finally`.
9. `core.js` guarda el turno visible y entrega un fallback local honesto si Ollama fallo.

## Configuracion efectiva antes del cambio

El `.env` real solo definia, entre las variables relevantes, `AESTER_OLLAMA_TIMEOUT=120` y no fijaba explicitamente los cuatro modelos FAST/SMART/fallback. La mayor parte del comportamiento provenia de defaults, `.env.example` y `models.json`.

- FAST declarativo: `aester-fast:latest`.
- SMART declarativo: `aester-normal:latest`.
- Modelo default/estabilizacion: `qwen2.5:1.5b`.
- Deep: `qwen2.5:3b`.
- Maximo de intentos: 1.
- Contexto global: 1024; FAST se reduce a 512.
- `think:false`, streaming activo y keep-alive global 5 minutos.
- El estado runtime mostraba 5 llamadas SMART, 0 exitos y ultimo modelo `qwen3:4b` con timeout; el modo estabilizacion acumulaba 219 llamadas, 201 exitos, media 6,98 s.

## Inventario real de Ollama

Salida verificada con `ollama list` el 2026-07-11:

| Modelo | Tamano | Base/familia | Cuantizacion | Uso recomendado tras auditoria |
|---|---:|---|---|---|
| `aester-bench-qwen3-no-think:latest` | 2,5 GB | Qwen3 4B | Q4_K_M | Solo artefacto de benchmark |
| `llama3.2:1b` | 1,3 GB | Llama 1B | Q4 | Candidato ligero descartado para SMART por calidad |
| `gemma3:4b` | 3,3 GB | Gemma 4B | Q4 | Descartado por TTFT/RAM |
| `qwen3:4b` | 2,5 GB | Qwen3 4B | Q4_K_M | Descartado como principal |
| `qwen2.5:1.5b` | 986 MB | Qwen2 1.5B | Q4_K_M | Candidato FAST/fallback |
| `qwen2.5:3b` | 1,9 GB | Qwen2 3.1B | Q4_K_M | Candidato FAST/SMART |
| `aester-fast:latest` | 1,9 GB | Qwen2.5 Coder 3B | Q4_K_M | Candidato FAST |
| `aester-normal:latest` | 1,9 GB | Qwen2.5 Coder 3B | Q4_K_M | Candidato SMART, nombre no implica base conversacional |
| `aester-code:latest` | 4,7 GB | Qwen2.5 Coder 7B | Q4_K_M | Solo codigo, no conversacion normal |
| `aester-creative:latest` | 4,9 GB | Llama 3.1 8B | Q4_K_M | Descartado por timeout/tamano |
| `qwen2.5-coder:3b` | 1,9 GB | Qwen2.5 Coder 3B | Q4_K_M | Codigo, no SMART principal |
| `qwen2.5-coder:7b` | 4,7 GB | Qwen2.5 Coder 7B | Q4_K_M | Demasiado pesado |
| `granite3.3:8b` | 4,9 GB | Granite 8B | Cuantizado | Demasiado pesado |
| `qwen2.5vl:latest` | 6,0 GB | Qwen2.5 VL | Cuantizado | Demasiado pesado y no necesario |
| `mistral:latest` | 4,4 GB | Mistral | Cuantizado | Demasiado pesado |
| `phi3:mini` | 2,2 GB | Phi-3 Mini | Cuantizado | Fallback legado, no prioritario |
| `llama3.1:8b` | 4,9 GB | Llama 3.1 8B | Q4_K_M | Demasiado pesado |
| `kimi-k2-thinking:cloud` | remoto | Cloud | N/A | Excluido: Aester debe operar local |

## Modelos personalizados

| Modelo | Base real | Parametros del Modelfile | Observacion |
|---|---|---|---|
| `aester-fast` | Qwen2.5 Coder 3B, 3.1B, Q4_K_M | ctx 1536, predict 60, temp 0.45, top_p 0.85, repeat 1.12 | Comparte pesos con `aester-normal`; cambia system y parametros |
| `aester-normal` | Qwen2.5 Coder 3B, 3.1B, Q4_K_M | ctx 3072, predict 220, temp 0.45, top_p 0.86, repeat 1.12 | No es Qwen conversacional base; system corto |
| `aester-creative` | Llama 3.1 8B, 8.0B, Q4_K_M | ctx 4096, predict 420, temp 0.72, top_p 0.9, repeat 1.08 | Casi 5 GB y timeout historico |
| `aester-code` | Qwen2.5 Coder 7B, 7.6B, Q4_K_M | ctx 4096, predict 360, temp 0.32, top_p 0.82, repeat 1.14 | Solo tareas tecnicas explicitamente solicitadas |

## Contexto e historial

El system completo anterior llego a 9.300-9.600 caracteres y aproximadamente 2.600 tokens. Se combinan identidad, reglas, perfil, memorias recuperadas, memoria heredada, working memory y contexto cognitivo; ademas hay recuperacion duplicada entre cognition y `prompt_builder.js`. Con `num_ctx=1024` parte del prompt se trunca y con 4096 el prefill domina el TTFT.

El historial visible se guarda con roles logicos en la memoria conversacional, pero no se envia como arreglo de mensajes a Ollama en la llamada actual. Para continuidad robusta se debe incluir un numero acotado de turnos recientes y mantener fuera logs, errores, instrucciones privadas y thinking.

## Riesgos y decisiones de correccion

- Desactivar el bypass de estabilizacion en la configuracion final para que opere el router real.
- Corregir la rubrica de `classifyBrain()` para que emociones, redaccion, explicaciones, preguntas abiertas y continuidad vayan a SMART; ordenes y consultas operativas breves a FAST.
- Permitir exactamente dos intentos: principal y fallback, sin circulos ni generaciones paralelas.
- Hacer fallbacks explicitos por rol y no ordenar automaticamente todos los modelos instalados.
- Separar keep-alive FAST/SMART y perfiles de inferencia.
- Enviar historial reciente acotado como mensajes, no toda la conversacion.
- Mantener `think:false` y no seleccionar Qwen3.

## Alcance preservado

No se modificaran interfaz, intro, avatar, animaciones, voz, n8n, credenciales, integraciones, acciones locales, archivos personales ni backups protegidos. Los cambios se limitaran a configuracion de modelos, router, cliente Ollama, contexto conversacional, pruebas y documentacion.
