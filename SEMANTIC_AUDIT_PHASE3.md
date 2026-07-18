# Auditoría semántica — Fase 3 (ruta canónica)

## Normalización única

`handleAesterChat` normaliza la entrada antes de cualquier clasificador. Por ello UI, llamada directa y Presence atraviesan el mismo normalizador y el mismo núcleo. La invocación se retira solo si queda una orden; `Hola Aester` se conserva como saludo.

Caso que fallaba antes:

- Entrada real: `aester abre spotify`.
- Antes: acción correcta, pero parámetro `query=aester`.
- Después: `Aester, abre Spotify` y `abre Spotify` producen el mismo input canónico, la misma acción `open_spotify_search` y los mismos parámetros; `query` ya no puede ser `aester`.

## Comparación de cinco canales

Para no abrir Spotify cinco veces, la comparación posterior usó la orden no efectual `Aester, quiero escuchar jazz` en el borde de backend de cada canal. La activación física y el STT quedan separados y se validan en las fases 2 y 7.

| Canal | HTTP | Ruta | Confianza | Parámetro | Resultado |
|---|---:|---|---:|---|---|
| UI web | 200 | `music_platform_choice` | 0.82 | `query=jazz` | aclaración correcta |
| Presence/hotword | 200 | `music_platform_choice` | 0.82 | `query=jazz` | aclaración correcta |
| Presence/clic | 200 | `music_platform_choice` | 0.82 | `query=jazz` | aclaración correcta |
| Presence/hotkey | 200 | `music_platform_choice` | 0.82 | `query=jazz` | aclaración correcta |
| Backend directo | 200 | `music_platform_choice` | 0.82 | `query=jazz` | aclaración correcta |

Los cinco devolvieron el modelo local determinista `aester-safe-actions`, el mismo texto y ningún efecto lateral.

## Determinista vs FAST vs SMART

Benchmark estructurado de cinco entradas, sin ejecutar herramientas ni cambiar modelos:

| Motor | JSON válido | Acción correcta |
|---|---:|---:|
| Reglas/alias deterministas | 5/5 | 5/5 |
| FAST `qwen2.5:1.5b` | 0/5 | 0/5 |
| SMART `qwen3:4b` | 0/5 | 0/5 |

FAST devolvió literalmente `type="action|conversation"`, que viola el enum. SMART no produjo el arreglo exigido. La salida de ambos fue rechazada por esquema; no hubo reparación libre ni ejecución. Decisión: comandos básicos registrados siguen siendo deterministas. Un modelo solo podrá intervenir ante ambigüedad real y su JSON deberá validar antes de cualquier acción.

Evidencia reproducible: `scripts/semantic_classifier_compare.mjs`, `runtime/semantic_classifier_compare.json` y `server/aester/tests/input_normalizer.test.js`.
