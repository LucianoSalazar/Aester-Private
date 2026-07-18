# Probar Aester Presence en cinco minutos

1. **Hotword y botón (1 min).** Confirma que el orbe está visible. Di una sola vez “Aester” y luego una pregunta
   breve. Si el ambiente es ruidoso, pulsa el orbe o `Ctrl+Alt+A`; sólo entonces debe mostrarse escucha/proceso/TTS.

2. **Silencio (30 s).** Pulsa el botón de micrófono o `Ctrl+Alt+M`. Debe mostrar `MIC_MUTED` y no reaccionar a
   “Aester”. Vuelve a pulsarlo para dejar hotword activo.

3. **Conversación continua (30 s).** En la bandeja, activa “Conversación continua”. Haz un turno y guarda silencio:
   debe cerrar el modo al recibir transcript vacío o tras 25 s de inactividad. Déjalo apagado al terminar.

4. **Herramientas seguras (1 min).** Di “Aester, abre Spotify y busca Daft Punk”. Debe abrir la búsqueda, sin
   prometer reproducción automática. Prueba también “abre YouTube y busca música para estudiar”.

5. **Google Workspace (30 s).** Hoy Gmail/Calendar/Docs/Drive requieren renovar OAuth en n8n. No pruebes envío de
   correo. Tras reautorizar, prueba primero lectura de Calendar; Gmail aún necesita un nodo de lectura limitada y
   Docs/Drive necesitan papelera antes de crear temporales.

6. **Abrir Aester y retirarla (30 s).** Di “abre Aester” para abrir `http://127.0.0.1:8001`. Di “retírate” o usa
   “Cerrar Presence” en bandeja: el proceso debe salir, pero la tarea programada queda habilitada para el próximo
   inicio de sesión.

Si no responde: revisa `http://127.0.0.1:9999/api/status`, `http://127.0.0.1:8001`, n8n en 5678 y Ollama en
11434. Los logs de Presence están en `logs/presence/` y se pueden borrar desde la bandeja sin borrar memoria.
