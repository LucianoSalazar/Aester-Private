# Traza semántica de Presence

Cada turno queda correlacionado por `turn_id` en `logs/presence/latency.jsonl`. La traza incluye activación, audio/RMS/dispositivo, STT y confianza disponible, endpoint, ruta, acción, registro, handler, estado HTTP, modelo, resultado, respuesta, estado final y si el micrófono quedó listo para el turno siguiente.

Por privacidad, el uso normal guarda hashes y longitudes, no el texto de la conversación. Para una sesión dorada explícita, crea el marcador `runtime/presence_semantic_trace_content.enabled`; se aplicará al siguiente turno sin reiniciar. Elimina el marcador al terminar la sesión. No se guarda audio.

Vista del último turno:

```powershell
C:\Python311\python.exe scripts\presence_turn_trace.py
```

Vista de un turno concreto:

```powershell
C:\Python311\python.exe scripts\presence_turn_trace.py <turn_id>
```

La transcripción literal y normalizada solo aparecen cuando el marcador de sesión está activo. No uses ese modo para dictar contraseñas, tokens ni otros secretos.
