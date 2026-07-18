# Resultados del benchmark final de Ollama

Fecha: 2026-07-11

Equipo: Samsung Galaxy Book4, Intel Core i5-1335U, 16 GB RAM, Windows 11

Ollama: local, `/api/chat`, streaming NDJSON, `think:false`

## Protocolo

- Se reutilizo el benchmark recuperado de 192/192 mediciones para contexto completo, descartes pesados y comparacion historica.
- La prueba nueva uso una medicion fria, un warm-up y luego 8 casos FAST o 10 casos SMART por candidato.
- FAST tuvo timeout de 15 s, `num_ctx=2048`, `num_predict=160`, temperatura 0.1 y seed 42.
- SMART tuvo timeout de 30 s, `num_ctx=2048`, `num_predict=220`, temperatura 0.55 y seed 42.
- La RAM es la suma aproximada del working set de `ollama.exe` y `llama-server.exe` despues de cada respuesta.
- Los archivos crudos son `OLLAMA_BENCHMARK_FINAL_RAW.json` y `OLLAMA_BENCHMARK_FAST_RETEST_RAW.json`.

## Evidencia recuperada: contexto completo anterior

| Modelo | Rol evaluado | TTFT frio | TTFT caliente mediano | Tiempo total mediano | Tokens/s | JSON valido | Calidad/contexto | RAM maxima | Errores | Puntuacion/decision |
|---|---|---:|---:|---:|---:|---:|---|---:|---:|---|
| `qwen2.5:1.5b` | SMART historico | No separado | 12,53 s | 15,15 s | 13,8 | N/A | Rapido, pero errores de identidad/criterio | 1.240 MB | 0 | No gana SMART |
| `llama3.2:1b` | SMART historico | No separado | 12,55 s | 15,67 s | 14,9 | N/A | Errores de contexto e identidad | 1.587 MB | 0 | Descartado SMART |
| `qwen2.5:3b` | SMART historico | No separado | 23,96 s | 29,38 s | 8,8 | N/A | Mejor criterio; prompt de 2.600 tokens lo frena | 2.196 MB | 0 | Repetir con prompt final compacto |
| `aester-normal:latest` | SMART historico | No separado | 23,93 s | 27,48 s | 7,9 | N/A | Correcto pero generico; base coder | 2.176 MB | 0 | Repetir con prompt final compacto |
| `aester-bench-qwen3-no-think` | SMART historico | No separado | 33,89 s | 41,17 s | 6,6 | N/A | Razonamiento visible dentro del contenido | 3.263 MB | 0 | Descartado |
| `gemma3:4b` | SMART historico | No separado | 51,78 s | 57,47 s | 7,8 | N/A | Natural, pero experiencia inutilizable | 4.976 MB | 0 | Descartado |

## Benchmark reducido FAST con JSON Schema

La primera pasada por instrucciones libres confirmo que ningun modelo producia JSON operativo fiable. Se repitieron solo los mismos ocho casos usando JSON Schema nativo de Ollama. Esto llevo la sintaxis a 100% en los dos mejores candidatos, pero no corrigio toda la semantica. Por eso la configuracion final usa el router determinista existente como validador y normalizador antes de ejecutar herramientas.

| Modelo | TTFT frio | TTFT warm-up | TTFT caliente mediano | Tiempo total mediano | Tokens/s | JSON valido | Clasificacion/parametros sin guard | RAM max. | Errores | Puntuacion FAST |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `qwen2.5:1.5b` | 5,97 s | 0,83 s | 0,72 s | 2,91 s | 16,9 | 8/8 | 5/8 | 1.270 MB | 0 | 88/100 |
| `aester-fast:latest` | 10,22 s | warm-up vacio | 1,00 s | 5,93 s | 9,1 | 8/8 | 5/8 | 2.255 MB | 1 warm-up | 70/100 |
| `qwen2.5:3b` | 10,44 s | 1,32 s | 0,99 s | 6,34 s | 8,7 | 6/8 | 3/8 | 2.189 MB | 2 timeouts | 55/100 |

Ponderacion FAST: latencia 35%, JSON 25%, clasificacion 20%, recursos 10%, estabilidad 10%. Con el guard determinista de produccion, los ocho casos generan JSON puro y correcto: 8/8.

## Benchmark reducido SMART con prompt compacto

| Modelo | TTFT frio | TTFT warm-up | TTFT caliente mediano | Tiempo total mediano | Tokens/s | Calidad | Contexto | Naturalidad | RAM max. | Errores | Puntuacion SMART |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `qwen2.5:3b` | 8,47 s | 1,57 s | 1,56 s | 11,01 s | 9,2 | 77/100 | 90/100 | 73/100 | 2.213 MB | 0 | 81/100 |
| `aester-normal:latest` | 8,98 s | 3,05 s | 1,25 s | 8,06 s | 9,0 | 60/100 | 70/100 | 67/100 | 2.195 MB | 0 | 70/100 |
| `qwen2.5:1.5b` | 5,70 s | 0,87 s | 0,85 s | 7,07 s | 18,5 | 51/100 | 70/100 | 60/100 | 1.279 MB | 0 | 65/100 |

Ponderacion SMART: calidad/coherencia 35%, contexto 20%, instrucciones 15%, naturalidad 15%, velocidad 10%, consumo 5%. La revision humana penalizo respuestas inventadas o literales aunque el chequeo automatico basico las marcara como no vacias.

### Hallazgos de calidad

- `qwen2.5:3b` dio la mejor explicacion, honestidad operativa, organizacion y continuidad. Su debilidad fue tomar literalmente el caso del gato abogado; se agrego una regla compacta para reconocer premisas absurdas o humoristicas.
- `aester-normal` fue mas rapido en varias respuestas, pero produjo redaccion torpe, datos legales inventados en el caso absurdo y menos criterio. Usa Qwen2.5 Coder 3B, no un modelo conversacional distinto.
- `qwen2.5:1.5b` fue el mas rapido y liviano, pero invento el tema de un mensaje al profesor, siguio literalmente el absurdo y perdio el referente en continuidad. Es adecuado como fallback de emergencia, no como SMART principal.

## Seleccion

- FAST ganador: `qwen2.5:1.5b`.
- FAST fallback: `aester-fast:latest`.
- SMART ganador: `qwen2.5:3b`.
- SMART fallback: `qwen2.5:1.5b`.
- Qwen3 4B queda excluido: no se compensa su TTFT, RAM ni razonamiento visible.
- Los modelos coder 7B y Llama 8B no se usan como conversacionales ni se mantienen cargados.

## Memoria observada

- Sin modelo cargado: Ollama servidor aproximadamente 70-100 MB, variable por proceso.
- FAST Qwen 1.5B: 1,25-1,28 GB.
- SMART Qwen 3B: 2,18-2,21 GB.
- `aester-fast`/`aester-normal`: 2,18-2,26 GB.
- Qwen3 4B recuperado: hasta 3,26 GB.
- Gemma 4B recuperado: hasta 4,98 GB.

La estrategia final mantiene FAST 30 minutos y SMART 8 minutos. Ollama descarga el modelo anterior cuando necesita cargar el siguiente; no se ejecutan dos generaciones simultaneas.

## Validacion de runtime final

El prompt SMART se redujo despues del benchmark comparativo para ajustarse al costo de prefill real de este equipo. La configuracion final usa system de hasta 800 caracteres, un turno reciente acotado, `num_thread=10` y `num_predict=160`.

| Prueba final | Solicitudes | Exitos | Media | Minimo | Maximo | Thinking | Modelos residentes al terminar |
|---|---:|---:|---:|---:|---:|---:|---|
| Carga FAST | 10 | 10 | 1,74 s | 1,16 s | 3,43 s | 0 | descargado antes de SMART |
| Carga SMART | 5 | 5 | 16,56 s | 9,25 s | 21,53 s | 0 | solo `qwen2.5:3b`, 2,1 GB |

El flujo real de conversacion en frio respondio con `qwen2.5:3b` en 23,93 s, sin fallback. La simulacion de modelo inexistente activo `qwen2.5:1.5b` en 3,37 s y marco `fallback_used=true`.
