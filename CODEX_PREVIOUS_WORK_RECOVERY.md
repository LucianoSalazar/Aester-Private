# Recuperacion del trabajo anterior de Codex sobre Ollama

Fecha de auditoria: 2026-07-11

Proyecto verificado: `D:\Aester\Aester_Activo`

Commit inicial: `b1f212b82b35a3537448193a2ebf8b9ff6b7f40b`

Rama de trabajo: `codex/ollama-final-brain-selection`

## Alcance y criterio

Se buscaron rastros tecnicos relacionados con Aester, Ollama y Codex en el proyecto activo, sesiones locales de Codex, artefactos de benchmark, Git y almacenamiento de aplicaciones. No se copiaron credenciales, cookies, tokens ni conversaciones ajenas. El chat original no se considera recuperado por completo: se recuperaron una transcripcion parcial relacionada y sus artefactos tecnicos derivados.

## Evidencia encontrada

| Ubicacion investigada | Artefacto encontrado | Fecha | Relacion con Aester | Contenido relevante | Estado de evidencia | Puede reutilizarse | Motivo |
|---|---|---:|---|---|---|---|---|
| `C:\Users\salaz\.codex\aester-brain-audit` | `benchmark.ps1`, `build-contexts.mjs`, Modelfile Qwen3 no-think, JSONL, CSV y metadata | 2026-07-10 | El constructor carga expresamente `D:/Aester/Aester_Activo` y usa el prompt real | 192 mediciones cerradas, 6 modelos, 8 casos, 2 contextos y 2 repeticiones | CONFIRMADO | Si | Metadata completa, 192 lineas JSONL, timestamps y metricas reproducibles |
| `C:\Users\salaz\.codex\sessions\2026\07\10\rollout-2026-07-10T19-56-36-...jsonl` | Transcripcion parcial de la sesion de auditoria | 2026-07-10 | `cwd` y mensajes apuntan al proyecto activo | Progreso visible hasta 152/192, criterios, hallazgos del prompt y mediciones intermedias | CONFIRMADO | Si, como trazabilidad | Coincide en modelos, tiempos y rutas con el harness recuperado |
| Mismo directorio de auditoria | `metadata-closed-20260710-201226.json` | 2026-07-10 | Directa | Inicia 20:12, finaliza 21:12, `result_count=192`, `think=false`, `num_ctx=4096`, `num_predict=48` | CONFIRMADO | Si | Prueba que el proceso siguio despues de desaparecer la conversacion visible |
| `D:\Aester\Aester_Activo\docs` | Documentos Multi-Brain, rendimiento y wiring cognitivo | 2026-06-18 a 2026-07-05 | Directa | Benchmarks cortos, timeouts previos, modelos descartados y arquitectura existente | CONFIRMADO | Parcialmente | Son evidencia historica valida, pero algunas mediciones usan prompts/configuracion antiguos |
| `D:\Aester\Aester_Activo\server\aester\config\models.json` | Benchmarks y configuracion declarativa anteriores | 2026-06-23 | Directa | `aester-fast` fue rapido; modelos 7B/8B y `aester-creative` agotaron timeout | CONFIRMADO | Parcialmente | Sirve para no repetir modelos pesados; debe contrastarse con inventario actual |
| Git del proyecto | `status`, ramas, log, reflog y stashes | 2026-07-11 | Directa | Un solo linaje de commits hasta `b1f212b`; muchos cambios preexistentes sin commit; ningun stash | CONFIRMADO | Si | Permite separar este trabajo y evita atribuir cambios previos a esta tarea |
| `AppData\Roaming` y `AppData\Local` relacionados | Busqueda por nombres y terminos Aester/Ollama/Codex | 2026-07-11 | Indirecta | No aparecio otro benchmark mas fiable que el artefacto de `.codex` | NO VERIFICADO | No | No se encontro un artefacto adicional relacionado que mejore la evidencia disponible |

## Trabajo anterior recuperado

- Se recupero el benchmark cerrado completo: no quedo en 152/192. La interfaz de Codex dejo de mostrar avances en 152, pero el proceso termino las 192 mediciones y cerro los archivos a las 21:12 CLT.
- Se confirmo que la corrida valida corrigio el muestreo de RAM para sumar `ollama.exe` y `llama-server.exe`.
- Se confirmo que el prompt real medido rondaba 2.600 tokens y que el limite efectivo anterior de `num_ctx=1024` podia truncarlo.
- Se confirmo que `think:false` ya se enviaba en `/api/chat`, pero el modelo Qwen3 adaptado aun produjo texto de razonamiento dentro de `message.content` en las respuestas completas.
- Se recuperaron perfiles de latencia y RAM suficientes para descartar sin repetir un benchmark extenso a Gemma 4B y Qwen3 4B con contexto completo.

## Trabajo parcialmente recuperado

- La conversacion original solo conserva mensajes de progreso hasta 152/192; no hay una conclusion final visible del agente.
- Los 192 resultados contienen respuestas y metricas, pero no una rubrica final de calidad ya puntuada.
- El benchmark recuperado es fuerte para SMART y contexto, pero no exige JSON de herramientas; FAST necesita una prueba reducida especifica.

## Trabajo que debe repetirse

- Ocho pruebas FAST de clasificacion/extraccion con JSON estricto para `aester-fast`, `qwen2.5:1.5b` y `qwen2.5:3b`.
- Un conjunto SMART reducido con prompt final compacto para comprobar calidad, honestidad y continuidad bajo la configuracion que realmente se aplicara.
- Pruebas del router y fallbacks dentro del flujo actual, porque la configuracion y el modo de estabilizacion pueden desviar la seleccion de cerebro.
- Simulacion controlada de modelo inexistente, prueba moderada de carga y regresiones del backend.

## Decisiones que ya cuentan con evidencia

- `qwen3:4b` no debe ser cerebro principal: incluso sin thinking estructurado tuvo mediana de TTFT de aproximadamente 33,9 s con contexto completo, maximo de 75,1 s, unos 3,26 GB de working set y razonamiento visible en el contenido.
- `gemma3:4b` no es viable en este equipo para el prompt completo: mediana de TTFT de aproximadamente 51,8 s y pico medido cercano a 4,98 GB.
- Modelos 7B/8B, incluidos la base de `aester-creative`, ya tienen evidencia previa de timeout y consumo impropio para uso normal en este hardware; no se descargaran ni se repetiran de forma masiva.
- `qwen2.5:1.5b` y `llama3.2:1b` dominan latencia/RAM, pero sus respuestas recuperadas muestran errores de identidad, contexto y criterio; no pueden ganar SMART solo por velocidad.
- `qwen2.5:3b` y `aester-normal` comparten tamano/latencia aproximados; `aester-normal` usa realmente la base `Qwen2.5 Coder 3B`, por lo que su nombre no demuestra superioridad conversacional.

## Proteccion y copia previa

Antes de modificar configuracion se guardaron los archivos relevantes y el estado Git inicial en:

`C:\Users\salaz\.codex\aester-brain-audit\pre-final-20260711-170944`

No se hizo `reset --hard`, limpieza de no rastreados, borrado de stashes, merge ni modificacion de backups protegidos.
