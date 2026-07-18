# Auditoría semántica — Fase 6: impedir respuestas a STT no confiable

Fecha: 2026-07-14

## Causa confirmada

La traza ya medía confianza de Faster Whisper, pero el valor no intervenía en la decisión: una transcripción no vacía podía llegar al backend aunque fuese muy débil. La barrera del prefijo protegía el hotword, pero clic y hotkey no tenían una política equivalente.

En las capturas reales recientes se observaron, entre otros, estos casos:

- confianza 0.1114, 2 caracteres: no era una orden utilizable;
- confianza 0.3152 sin prefijo de wake word: ya fue bloqueada por `stt_wake_prefix_missing`;
- confianza 0.4083 con contenido de longitud plausible: no debe rechazarse por umbral.

## Corrección

- Umbral conservador por defecto: 0.22, configurable con `AESTER_PRESENCE_STT_MIN_CONFIDENCE` y acotado entre 0.05 y 0.60.
- Una transcripción por debajo del umbral no toca `/api/chat`; Aester pide repetir una sola vez.
- Texto vacío o incoherente tampoco llega al backend.
- Vosk, que no entrega una confianza comparable, no se rechaza solo por tener `confidence = null`.
- Si un candidato de hotword no conserva un prefijo Aester/Esther/Aster confirmado por STT, Presence permanece silencioso para no hablarle al ambiente.
- La traza registra `transcript_rejected`, causa, confianza, umbral y longitud, nunca el contenido literal en producción.
- Después de la aclaración, la máquina de estados sigue el mismo TTS/cooldown y vuelve a `IDLE_HOTWORD`.

## Validación

- Suite específica de guardia STT y traza: 10/10.
- Suite Python completa posterior al cambio: 67/67.
- Baja confianza: respuesta de aclaración local y `backend_skipped`.
- Texto incoherente: rechazado.
- Confianza 0.41: aceptada.
- Confianza no disponible: aceptada si el texto es coherente.
- Hotword sin prefijo STT confirmado: silencio y cero llamada al backend.

No se almacenó audio ni se habilitó contenido literal en los logs.
