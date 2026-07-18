# Aester Internal Security Layer

Fecha: 2026-06-23

## Checkpoint

Antes de modificar se creo:

```text
C:\Users\salaz\OneDrive\Desktop\Aester-checkpoints\Aester-Security-Layer-Checkpoint-20260623-183736.zip
```

Para volver al checkpoint: cerrar Aester, extraer ese ZIP sobre una carpeta aparte y comparar/restaurar solo los archivos necesarios. No hacer rollback total si hay cambios posteriores utiles.

## Que protege

La capa protege:

- acciones locales;
- rutas y archivos;
- memoria normal y premium;
- secretos y tokens;
- prompt injection;
- n8n/webhooks;
- endpoints API;
- procesos gestionados;
- Recovery Mode.

No cambia la interfaz, no toca el orbe, no cambia colores ni layout.

## Modulos creados

- `server/aester/security/security_manager.js`
- `server/aester/security/permissions.js`
- `server/aester/security/action_guard.js`
- `server/aester/security/path_guard.js`
- `server/aester/security/secret_guard.js`
- `server/aester/security/prompt_guard.js`
- `server/aester/security/rate_limiter.js`
- `server/aester/security/security_logger.js`
- `server/routes/security.js`

## Niveles de permiso

- Nivel 0: seguro, permitido.
- Nivel 1: bajo riesgo, permitido con validacion.
- Nivel 2: requiere confirmacion.
- Nivel 3: confirmacion fuerte.
- Nivel 4: bloqueado por defecto.

Decisiones:

- `allow`
- `ask_confirmation`
- `deny`
- `fallback_safe`

## Acciones permitidas

Ejemplos:

- responder;
- calcular;
- mostrar estado;
- buscar memoria de forma redactada;
- guardar notas dentro de `data/aester/notes`;
- abrir enlaces de bajo riesgo si pasan validacion.

## Acciones con confirmacion

Ejemplos:

- crear documentos;
- crear carpetas/proyectos;
- abrir carpetas locales;
- leer documentos privados;
- hacer busquedas externas;
- usar n8n;
- escribir fuera de `data/aester`.

La respuesta queda en estado `confirming` y no ejecuta la accion.

## Acciones bloqueadas

Ejemplos:

- ejecutar comandos arbitrarios;
- PowerShell generado por IA;
- borrar carpetas completas;
- manipular `.env` o credenciales;
- enviar correos automaticamente;
- subir archivos personales a internet;
- n8n sin secreto;
- path traversal con `..`;
- rutas criticas del sistema.

## Path Guard

Escritura segura por defecto:

```text
data/aester/
data/aester/notes/
data/aester/media/inbound/
data/aester/exports/
data/aester/logs/
data/aester/documents/
data/aester/memory/
```

Bloquea:

- `C:\Windows`
- `C:\Program Files`
- `AppData`
- raiz del disco;
- traversal `../`;
- borrado de carpetas completas;
- escritura fuera de carpetas seguras sin confirmacion.

## Secret Guard

Detecta y censura:

- OpenAI keys;
- GitHub tokens;
- Telegram bot tokens;
- bearer tokens;
- JWT;
- passwords;
- webhook secrets;
- API keys.

Formato de censura:

```text
sk-****1234
```

Si el usuario pega un secreto, Aester responde localmente y no lo envia a Ollama ni lo guarda en memoria.

## Prompt Guard

Bloquea instrucciones como:

- ignorar reglas;
- revelar claves;
- borrar archivos;
- ejecutar comandos;
- enviar archivos/memoria por webhook;
- leer todo el disco;
- desactivar seguridad.

El contenido de documentos se trata como datos no confiables: no puede ordenar acciones.

## Seguridad de memoria

Cambios:

- `rememberPreference` y `rememberDecision` no guardan secretos.
- `addConversationTurn` redacta secretos antes de guardar.
- `buildPromptContext` usa memoria compacta y redactada.
- memoria premium no guarda secretos.
- `/api/memory/raw` queda deshabilitado salvo `AESTER_ALLOW_RAW_MEMORY=true`.
- `/api/memory/search` redacta resultados premium.

## Seguridad n8n

n8n queda protegido con:

- allowlist;
- secreto por `.env`;
- bloqueo si falta `N8N_WEBHOOK_SECRET`;
- timeout existente;
- respuesta sin payload sensible;
- logs sin secretos.

Si n8n falla o no esta configurado, Aester sigue funcionando.

## Recovery Mode

Variable:

```text
AESTER_RECOVERY_MODE=false
```

Cuando se activa:

- no se inicia Ollama automaticamente;
- Multi-Brain selecciona `aester-recovery-local`;
- chat responde local seguro;
- acciones sensibles se bloquean;
- n8n se bloquea;
- escritura queda limitada a rutas seguras;
- la interfaz sigue disponible.

## Security Status

Endpoint:

```text
GET /api/security/status
```

Devuelve:

- `securityLayer`
- `recoveryMode`
- `sensitiveActionsEnabled`
- `n8nProtected`
- `pathGuardEnabled`
- `secretGuardEnabled`
- `promptGuardEnabled`
- `rateLimiterEnabled`
- `lastSecurityEvent`
- `blockedActionsCount`
- `logFile`

No expone secretos.

## Logs

Archivo:

```text
data/aester/logs/security.log
```

Registra:

- accion;
- decision;
- nivel;
- riesgo;
- modulo;
- timestamp;
- resumen;
- metadata segura.

No registra secretos ni payloads completos.

## Variables agregadas

```text
AESTER_SECURITY_LAYER=true
AESTER_RECOVERY_MODE=false
AESTER_SENSITIVE_ACTIONS_ENABLED=true
AESTER_PATH_GUARD=true
AESTER_SECRET_GUARD=true
AESTER_PROMPT_GUARD=true
AESTER_RATE_LIMITER=true
AESTER_N8N_SECURITY=true
```

## Archivos tocados

- `.env`
- `.env.example`
- `.gitignore`
- `desktop_app/main.py`
- `docs/AESTER_SECURITY_LAYER_PLAN.md`
- `docs/AESTER_SECURITY_LAYER_IMPLEMENTATION.md`
- `server/index.js`
- `server/routes/security.js`
- `server/routes/status.js`
- `server/routes/chat.js`
- `server/routes/memory.js`
- `server/routes/tasks.js`
- `server/routes/tts-routes.js`
- `server/aester/safety.js`
- `server/aester/core.js`
- `server/aester/tools.js`
- `server/aester/n8n-client.js`
- `server/aester/automations.js`
- `server/aester/memory.js`
- `server/aester/memory/premium-memory.js`
- `server/aester/documents/document-tools.js`
- `server/aester/brain/multi_brain.js`
- `server/aester/ollama-process.js`
- `server/aester/security/*`

## Como probar

```powershell
npm run build
node --check .\server\aester\security\security_manager.js
python .\desktop_app\main.py --check
Invoke-RestMethod http://127.0.0.1:9999/api/security/status
```

Casos esperados:

- `hola`: local rapido.
- `calculate`: permitido.
- `create_word_document`: pide confirmacion.
- `run_command`: bloqueado.
- secreto pegado: censurado y no enviado a Ollama.
- path traversal: bloqueado.
- n8n sin secreto: bloqueado.
- Recovery Mode: Multi-Brain usa cerebro local.

## Pruebas ejecutadas

Resultado final de la fase:

- `npm run build`: OK. Vite mantiene advertencias existentes sobre GSAP no modular y chunk grande.
- `node --check`: OK en archivos JS modificados y modulos nuevos de seguridad.
- `python .\desktop_app\main.py --check`: OK.
- `http://127.0.0.1:8001/`: HTTP 200.
- `http://127.0.0.1:9999/api/status`: HTTP 200, incluye `security.securityLayer=true`.
- `http://127.0.0.1:9999/api/model-status`: HTTP 200, Ollama conectado, modelo normal `qwen2.5:1.5b`.
- `http://127.0.0.1:9999/api/brain/status`: HTTP 200, Multi-Brain activo en modo `auto`.
- `http://127.0.0.1:9999/api/security/status`: HTTP 200, guardias activos y logs en `data/aester/logs/security.log`.
- `hola`: respuesta local rapida en 24 ms con `aester-ultra-fast-local`.
- `calculate`: permitido.
- `create_word_document`: pide confirmacion.
- `run_command`: bloqueado.
- secreto pegado: redactado como `sk-****cdef`.
- path traversal: bloqueado con `path_traversal`.
- n8n sin `N8N_WEBHOOK_SECRET`: bloqueado con `n8n_secret_missing`.
- Ollama offline simulado con host invalido: no rompe Aester; `hola` responde local con `aester-ultra-fast-local`.
- Recovery Mode: Multi-Brain selecciona proveedor local por `recovery_mode`.
- UI navegador: overlay oculto, input editable, microfono sin pantalla gris, orbe/canvas activo, nucleo ocultable/mostrable, sin errores de consola.

## Desactivar temporalmente

No recomendado. Para diagnostico local:

```text
AESTER_SECURITY_LAYER=false
```

Mantener `AESTER_SECRET_GUARD=true` salvo que sea una prueba controlada.
