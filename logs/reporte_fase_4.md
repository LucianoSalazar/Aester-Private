# Reporte de validación — Fase 4

Fecha: 2026-07-15

## Resultado

Fase 4 aprobada. Los cuatro Modelfiles quedaron versionados y reproducibles, las bases pesadas/no conversacionales se sustituyeron por modelos ya instalados adecuados a CPU, y los tres tipos de tarea mejoraron en prueba fría. No se instaló ningún modelo nuevo.

## Cambios por Modelfile

| Modelo | Antes | Después | Motivo |
|---|---|---|---|
| `aester-fast` | Qwen2.5 Coder 3B, 1,9 GB | Qwen2.5 1.5B, 986 MB | El router ya resuelve intención; FAST prioriza TTFT y respuestas breves. |
| `aester-normal` | Qwen2.5 Coder 3B | Qwen2.5 3B conversacional | Mejor ajuste a consulta/planificación, manteniendo 1,9 GB. |
| `aester-creative` | Llama 3.1 8B, 4,9 GB | Qwen2.5 3B, 1,9 GB | La base anterior agotaba timeout en CPU; la nueva respondió en 14,98 s fría. |
| `aester-code` | Qwen2.5 Coder 7B, 4,7 GB | Qwen2.5 Coder 3B, 1,9 GB | La base anterior agotaba timeout; la nueva respondió en 16,51 s fría. |

## Thinking

- Modelos Qwen3 afectados: 0.
- Apariciones de `think:false` en los Modelfiles: 0.
- Visible thinking en smokes de los cuatro roles: 0.
- Decisión: no inyectar `/no_think` porque todos los modelos finales son Qwen2.5; la prueba estática exige `/no_think` automáticamente si en el futuro aparece una base Qwen3.

## Latencia fría antes/después

Mismo host, prompts, límites, seed, `num_ctx=1024`, modelo descargado de RAM antes de cada caso.

| Tipo | Modelo | Antes ms | Después ms | Cambio | TPS antes→después |
|---|---|---:|---:|---:|---:|
| Charla simple | `aester-fast` | 43.828,4 | 7.206,1 | -83,6% | 4,64 → 8,12 |
| Consulta simple | `aester-normal` | 24.458,4 | 18.839,8 | -23,0% | 5,76 → 6,41 |
| Tarea multi-paso JSON | `aester-normal` | 48.891,8 | 38.665,3 | -20,9% | 5,06 → 6,41 |

Desglose posterior:

- FAST: carga 2.720,9 ms, prefill 2.806,5 ms, generación 1.600,4 ms.
- Consulta: carga 3.170,7 ms, prefill 5.447,2 ms, generación 10.137,7 ms.
- Plan: carga 3.473,9 ms, prefill 7.015,1 ms, generación 28.093,2 ms.
- La planificación sigue lejos de tiempo conversacional en frío; el límite de 2–6 pasos y el retry único de Fase 3 contienen su costo.

La corrida posterior conjunta excedió la ventana por un worker que seguía finalizando la generación estructurada; `ollama stop` lo cerró limpiamente. Se repitieron los tres casos por separado, con idénticos parámetros, y todos completaron.

## Clasificador dedicado

- Router determinista Fase 3, 1.000 llamadas: 0,0031–0,0122 ms promedio por llamada según corrida.
- Modelo FAST optimizado en frío: 7.206,1 ms.
- Incluso el benchmark caliente histórico del modelo más chico estaba alrededor de 720 ms TTFT.
- Recomendación: no crear ni instalar un modelo de clasificación. Sería al menos órdenes de magnitud más lento y menos confiable que el router determinista 12/12.

## Modelos y recursos

- Modelos listados antes: 18.
- Modelos listados después: 18.
- Descargas/instalaciones nuevas: 0.
- `aester-creative` smoke: 14.978,3 ms, 6,33 tok/s, sin thinking.
- `aester-code` smoke: 16.511,3 ms, 5,92 tok/s, sin thinking.
- El ahorro de tamaño de tags activos es aproximado: FAST -0,9 GB, creative -3,0 GB, code -2,8 GB. Los blobs previos siguen instalados por otros tags y no se borraron.

## Pruebas

- `node tests/test_modelfiles_phase4.mjs` — valida bases, parámetros y política Qwen3.
- `node scripts/benchmark_phase4.mjs --label=before` — 3/3 casos OK.
- Misma batería posterior por tipo — 3/3 casos OK.
- Smokes `aester-creative` y `aester-code` — 2/2 OK.
- Ollama `0.30.10` siguió saludable; no se modificó el backend.

## Rollback

Las definiciones exactas anteriores están en `backups/ollama/pre-phase4-2026-07-15/`. Para restaurar un tag se usa `ollama create <tag> -f <archivo>`. El backup completo de la fase está en `D:\Aester\Backups\pre-fase-4-2026-07-15_182821`.
