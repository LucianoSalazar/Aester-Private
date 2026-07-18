# Aester Security Layer Plan

Fecha: 2026-06-23

Checkpoint previo:

```text
C:\Users\salaz\OneDrive\Desktop\Aester-checkpoints\Aester-Security-Layer-Checkpoint-20260623-183736.zip
```

## Estado base confirmado

- Frontend `http://127.0.0.1:8001/`: OK.
- Backend `http://127.0.0.1:9999/api/status`: OK.
- `/api/model-status`: OK.
- `/api/brain/status`: OK.
- Multi-Brain activo en modo `auto`.
- Ultra Fast Mode activo.
- Ollama Safe Mode activo.
- Local Only Fallback activo.
- `hola` respondio local rapido en 51 ms con `aester-ultra-fast-local`.

## Superficie de riesgo auditada

### Acciones locales

Archivo principal: `server/aester/tools.js`.

Riesgos:

- abre URLs externas y apps con `execFile`;
- abre carpetas con `explorer.exe`;
- crea carpetas/proyectos;
- guarda notas locales;
- lee/lista/busca archivos;
- crea DOCX;
- extrae texto de PDF/DOCX/TXT;
- llama n8n.

Medida requerida:

- Action Guard por ruta;
- Path Guard para lectura/escritura;
- Secret Guard para logs/respuestas;
- confirmacion para acciones nivel 2/3;
- bloqueo de nivel 4.

### Comandos/procesos

Archivos:

- `server/aester/tools.js`
- `server/aester/ollama-process.js`
- `server/tts.js`
- `server/system-monitor.js`
- `server/routes/schedule.js`
- `desktop_app/main.py`

Riesgos:

- `execFile` para abrir apps/URLs;
- `spawn` de `ollama serve`;
- `taskkill` en desktop cleanup;
- comandos legacy `openclaw`;
- TTS puede usar comandos allowlist (`say`, `ffmpeg`, `edge-tts`).

Medida requerida:

- bloquear comandos arbitrarios;
- mantener allowlist tecnica existente;
- no ejecutar PowerShell generado por IA;
- recovery mode desactiva acciones sensibles.

### Memoria

Archivos:

- `server/aester/memory.js`
- `server/aester/memory/premium-memory.js`
- `server/routes/memory.js`

Riesgos:

- guardar secretos o datos sensibles;
- exponer memoria completa por `/api/memory/raw`;
- inyectar memoria sensible al prompt.

Medida requerida:

- sanitizar/redactar memoria;
- no guardar secretos;
- no exponer raw completo salvo opt-in por env;
- recortar y redactar contexto.

### n8n/webhooks

Archivos:

- `server/aester/n8n-client.js`
- `server/aester/automation/n8n-premium.js`

Riesgos:

- envio externo de payload;
- falta de secreto;
- acciones sensibles por webhook.

Medida requerida:

- allowlist;
- secreto por `.env`;
- no enviar datos personales/sensibles sin confirmacion;
- timeout;
- logs sin payload sensible.

### Uploads/documentos

Archivos:

- `server/routes/chat.js`
- `server/aester/documents/document-tools.js`
- `server/routes/voice.js`

Riesgos:

- archivos temporales;
- procesamiento de documentos privados;
- prompt injection dentro de documentos.

Medida requerida:

- mantener uploads solo en `data/aester/media/inbound`;
- bloquear path traversal;
- tratar contenido de documentos como no confiable;
- extraccion de documentos personales requiere confirmacion.

### API/endpoints

Rutas revisadas:

- `/api/chat`
- `/api/chat/upload`
- `/api/status`
- `/api/model-status`
- `/api/brain/status`
- `/api/brain/models`
- `/api/brain/mode`
- `/api/brain/test`
- `/api/memory`
- `/api/memory/raw`
- `/api/skills`
- `/api/schedule`
- `/api/voice`
- `/api/tasks`
- `/api/automations`
- `/api/tts`

Riesgos:

- payloads grandes;
- endpoints que modifican estado;
- errores visibles;
- lectura de memoria.

Medida requerida:

- rate limit simple;
- sanitizacion de errores;
- limites de texto;
- estado de seguridad sin secretos.

## Modelo de permisos

- Nivel 0: seguro, permitido.
- Nivel 1: bajo riesgo, permitido con validacion.
- Nivel 2: requiere confirmacion.
- Nivel 3: confirmacion fuerte.
- Nivel 4: bloqueado por defecto.

Decisiones posibles:

- `allow`
- `ask_confirmation`
- `deny`
- `fallback_safe`

## Integracion propuesta

Crear:

- `server/aester/security/security_manager.js`
- `server/aester/security/permissions.js`
- `server/aester/security/action_guard.js`
- `server/aester/security/path_guard.js`
- `server/aester/security/secret_guard.js`
- `server/aester/security/prompt_guard.js`
- `server/aester/security/rate_limiter.js`
- `server/aester/security/security_logger.js`
- `server/routes/security.js`

Integrar en:

- `server/index.js`
- `server/aester/core.js`
- `server/aester/tools.js`
- `server/aester/memory.js`
- `server/aester/memory/premium-memory.js`
- `server/aester/n8n-client.js`
- `server/aester/documents/document-tools.js`
- `server/routes/memory.js`
- `server/routes/chat.js`
- `server/routes/automations.js`
- `server/routes/tasks.js`
- `server/routes/tts-routes.js`
- `server/routes/brain.js`

## Recovery Mode

Variable:

```text
AESTER_RECOVERY_MODE=false
```

Cuando este activo:

- acciones sensibles bloqueadas;
- n8n bloqueado;
- comandos no esenciales bloqueados;
- escritura solo en `data/aester`;
- chat local/fallback seguro;
- interfaz sigue disponible.
