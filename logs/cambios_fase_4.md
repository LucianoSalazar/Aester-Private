# Cambios — Fase 4: Inteligencia especializada

Fecha: 2026-07-15
Rama: `fase-4-inteligencia-especializada`
Backup previo: `D:\Aester\Backups\pre-fase-4-2026-07-15_182821` (70.523 archivos, 3.353.885.595 bytes, 0 errores)

## Auditoría

- No existían Modelfiles versionados: las definiciones estaban sólo en los manifests de Ollama.
- Se exportaron las cuatro definiciones anteriores, completas, a `backups/ollama/pre-phase4-2026-07-15/` (4 archivos, 49.296 bytes).
- Ningún modelo Aester usaba Qwen3: `fast`/`normal` eran Qwen2.5 Coder 3B, `creative` Llama 3.1 8B y `code` Qwen2.5 Coder 7B.
- Por lo tanto no había un modelo afectado por thinking; no se inyectó `/no_think` donde sería texto literal sin efecto útil.

## Ajustes

- `aester-fast`: base Coder 3B → Qwen2.5 1.5B; 1,9 GB → 986 MB.
- `aester-normal`: base Coder 3B → Qwen2.5 conversacional 3B; tamaño 1,9 GB.
- `aester-creative`: Llama 3.1 8B (4,9 GB, timeout histórico) → Qwen2.5 3B (1,9 GB).
- `aester-code`: Qwen2.5 Coder 7B (4,7 GB, timeout histórico) → Qwen2.5 Coder 3B (1,9 GB).
- Se compactaron system prompts y se fijaron parámetros por rol (`num_ctx`, `num_predict`, temperatura, top-p/top-k, penalización, seed).
- Las cuatro etiquetas ya existían y se recrearon usando exclusivamente blobs instalados; la lista se mantuvo en 18 modelos.

## Reproducibilidad

- Modelfiles activos: `ollama/Modelfile.aester-*`.
- Exportador de rollback: `scripts/export_ollama_modelfiles.mjs`.
- Benchmark reproducible: `scripts/benchmark_phase4.mjs`.
- Evidencia cruda: `logs/phase4_benchmark_before.json` y tres archivos `logs/phase4_benchmark_after_*.json`.
- Test estático: `tests/test_modelfiles_phase4.mjs`.

## Límites preservados

- No se instaló ningún modelo.
- No se tocó `server/aester/ollama.js`, el protocolo HTTP, timeouts del backend ni su lógica de fallback.
- No se agregaron visión, razonamiento pesado ni ejecución paralela de modelos.
