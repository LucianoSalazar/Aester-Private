# Cambios — Fase 5: Voz avanzada

Fecha: 2026-07-15
Rama: `fase-5-voz-avanzada`
Backup previo: `D:\Aester\Backups\pre-fase-5-2026-07-15_184449` (70.570 archivos, 3.354.538.624 bytes, 0 errores)

## Ruta primaria

- Wake word: OpenWakeWord custom `presence/models/aester.onnx`, umbral 0,9 y 4 frames consecutivos.
- Verificación: faster-whisper local debe reconocer la frase completa `Aester, te necesito` antes de emitir la activación.
- VAD: Silero ONNX incluido con faster-whisper, usado para inicio y fin de habla; el detector RMS anterior queda como fallback.
- STT: faster-whisper `base`, CPU `int8`, VAD interno activo y beam 1 en Presence.
- TTS: Kokoro 82M local, voz masculina española `em_alex`, mediante worker persistente precargado.
- Fallbacks TTS preservados: Edge TTS y pyttsx3.
- Interrupción: iniciar una nueva captura llama a `tts.stop()` antes de escuchar al usuario.

## Decisión de activación

El umbral acústico 0,998 eliminaba falsos positivos sintéticos, pero reducía el recall real del holdout a 60 %. Se conservó 0,9 para sensibilidad y se agregó verificación lingüística de la frase completa. La validación local de `Aester, te necesito` obtuvo score 0,99970794, transcripción correcta y resultado aprobado. El audio temporal fue eliminado.

## Implementación

- `desktop_app/voice/silero_vad.py`: estado streaming de inicio/fin sobre Silero ONNX.
- `desktop_app/voice/audio_capture.py`: Silero en captura normal y streaming, con fallback RMS.
- `scripts/kokoro_worker.py` y `desktop_app/voice/tts_provider.py`: proceso Kokoro persistente, síntesis temporal y cascada de fallback.
- `presence/hotword.py`: configuración desde `config/voice_pipeline.json` y verificación de frase.
- `presence/instrumented_engine.py`: Presence respeta Kokoro como proveedor primario.
- `scripts/presence_hotword_live_evaluation.py`: cierre automático confiable para pruebas ambientales sin interfaz.
- Scripts y pruebas reproducibles en `scripts/*phase5*` y `tests/test_voice_phase5.py`.

## Privacidad y límites

- Wake word, VAD, STT y TTS corren localmente.
- La prueba ambiental no persistió audio ni negativos duros.
- No se modificó el puerto del frontend ni código de avatar.
- La latencia CPU sigue por encima del ideal conversacional; se documenta sin ocultarla.
