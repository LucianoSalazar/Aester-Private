# Reporte de validación — Fase 5

Fecha: 2026-07-15

## Resultado

El pipeline de voz avanzado quedó integrado y activo en Presence: OpenWakeWord + verificación de frase, Silero VAD, faster-whisper `base`, router/cerebro existente y Kokoro `em_alex`. Los criterios funcionales pasan; la latencia está medida pero queda **parcial** respecto del ideal de 3–4 segundos por las limitaciones de CPU observadas.

## Wake word

### Línea base problemática

La configuración acústica anterior (umbral 0,9, sólo palabra `Aester`) produjo 4 falsos positivos en 300,954 s, equivalentes a 47,85/h. Subir el umbral a 0,998 daba 0 falsos positivos sintéticos, pero sólo 60 % de recall en las últimas 10 muestras reales.

### Política final y prueba de 10 minutos

- Activación acústica: `Aester`, umbral 0,9, 4 frames.
- Confirmación local obligatoria: faster-whisper debe contener `Aester, te necesito`.
- Duración ambiental real: 600,656 s.
- Wake words intencionales: 0.
- Falsos positivos: **0** (0/h).
- Audio persistido: no.
- Proveedor al inicio y al final: OpenWakeWord.

La frase completa también pasó una prueba offline local: score máximo 0,99970794, detección acústica positiva y transcripción `Aester te necesito.` validada. El audio temporal no se conservó.

Evidencia: `logs/phase5_hotword_ambient_10m.json`, `logs/phase5_hotword_threshold.json` y `logs/phase5_activation_phrase_validation.json`.

## VAD, STT, TTS e interrupción

- Silero detectó inicio y fin de habla en **10/10** audios de voces no vistas por el caso de prueba.
- faster-whisper está activo con modelo local `base`, CPU `int8`; Vosk permanece disponible como fallback.
- Kokoro local está instalado (cache: 336.636.218 bytes), sintetizó `em_alex` a mono/24 kHz.
- Fallo simulado de Kokoro cayó correctamente a Edge TTS.
- Estado de runtime confirma también pyttsx3 disponible.
- Barge-in: una nueva captura produjo exactamente 1 llamada a `tts.stop()`.

Después del reinicio, `runtime/presence_runtime_manifest.json` confirmó:

- PID nuevo 17948, estado `idle/ready`.
- TTS `kokoro`, proveedor activo `kokoro`, voz `em_alex`.
- Fallbacks Edge TTS y pyttsx3 disponibles.
- Hotword `verified`, umbral 0,9, 4 frames y frase `Aester, te necesito`.
- Silero cargado desde el árbol activo, sin módulos de backup.

## Latencia de extremo a extremo

Método: audio local, desde fin de habla hasta WAV de respuesta listo; no incluye reproducción. Se midió cold start y ruta caliente.

| Caso | STT caliente | Backend/router/cerebro | Kokoro caliente | Total caliente |
|---|---:|---:|---:|---:|
| `Hola Aester` / respuesta breve | 2.366,9 ms | 59,3 ms | 6.996,1 ms | **9.422,3 ms** |
| `Responde solo con listo` / beam 1 | 4.151,4 ms | 51,0 ms | 4.388,3 ms | **8.590,7 ms** |

Precarga fría de Kokoro: 33.370,7–54.646,9 ms. El worker persistente desplaza ese costo al arranque, pero la síntesis caliente sigue siendo el cuello principal. La segunda medición coincidió con carga concurrente de Presence y evaluación ambiental, por lo que representa un escenario de contención, no el mejor caso. En runtime estabilizado se observaron aproximadamente 760 MB RSS para Presence y 1,42 GB para el proceso efectivo de Kokoro (más un launcher de 4 MB), una huella relevante para este equipo.

Conclusión: la ruta es funcional, pero no alcanza el ideal de 3–4 s en este CPU. Próxima optimización recomendada: precarga coordinada, respuestas de voz más cortas, reducción de la huella del worker y benchmark sin carga concurrente antes de considerar un modelo/voz más liviano.

## Pruebas ejecutadas

- `python tests/test_voice_phase5.py`: 10/10 VAD; Kokoro OK; fallback Edge OK; barge-in OK.
- `python -m pytest tests/test_presence_hotword_verified.py -q`: 8/8.
- `python scripts/validate_activation_phrase_phase5.py`: aprobado.
- Ambient 10 minutos: 0 falsos positivos.
- `node tests/test_executive_brain.mjs`: router, planificador, permisos y límites aprobados.
- Backend `http://127.0.0.1:9999/api/health`: HTTP 200.
- Frontend `http://127.0.0.1:8001/`: HTTP 200.

## Estado de criterios

| Criterio | Estado |
|---|---|
| Wake word sin falsos positivos excesivos durante 10 min | Cumplido: 0/600,656 s |
| VAD en al menos 10 pruebas | Cumplido: 10/10 |
| Latencia documentada y razonable/ideal 3–4 s | Parcial: documentada, 8,59–9,42 s |
| Interrupción de voz | Cumplido |
| Fallbacks Edge TTS y pyttsx3 | Cumplido |
