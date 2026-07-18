# Aester Multi-Brain Engine

Fecha: 2026-06-23

## Estado inicial

La auditoria previa ya estaba completada. Esta fase no repitio limpieza, no cambio UI, no toco el orbe, no cambio colores y no agrego componentes visuales.

Checkpoint creado antes de modificar:

```text
C:\Users\salaz\OneDrive\Desktop\Aester-checkpoints\Aester-MultiBrain-Checkpoint-20260623-180740.zip
```

Estado base confirmado antes de integrar Multi-Brain:

- Frontend `http://localhost:8001/`: respondia.
- Backend `http://localhost:9999/api/status`: respondia.
- Backend `http://localhost:9999/api/model-status`: respondia.
- Ollama `http://127.0.0.1:11434/api/tags`: respondia.
- Ultra Fast Mode: activo.
- Safe Mode: activo.
- Local Only Fallback: activo.
- Modelo normal: `qwen2.5:1.5b`.

## Que se implemento

Se agrego una capa de seleccion de cerebro sobre el flujo existente de Aester. No reemplaza el core, no reemplaza el router premium, no cambia memoria y no ejecuta multiples modelos por respuesta normal.

Archivos principales:

- `server/aester/config/models.json`
- `server/aester/brain/multi_brain.js`
- `server/aester/ollama-process.js`
- `server/routes/brain.js`
- `server/aester/core.js`
- `server/routes/chat.js`
- `server/index.js`
- `desktop_app/main.py`
- `start_aester.bat`
- `start_aester.ps1`
- `.env`
- `.env.example`
- `.gitignore`
- `docs/AESTER_MULTI_BRAIN_IMPLEMENTATION.md`

## Cerebros configurados

- `local`: respuestas locales ultra rapidas y fallback si Ollama esta lento/offline.
- `fast`: `aester-fast:latest`, para mensajes cortos. Timeout rapido: 20s; primer token: 18s.
- `balanced`: `qwen2.5:1.5b`, cerebro normal por defecto.
- `technical`: `qwen2.5-coder:3b`, deshabilitado por defecto porque el benchmark fue lento.
- `research`: `qwen2.5:1.5b`, investigacion sin subir a modelos pesados por defecto.
- `deep`: `qwen2.5:3b`, deshabilitado por defecto porque el benchmark fue lento.

Council Mode queda apagado:

```text
AESTER_COUNCIL_MODE=false
```

Aester no usa varios modelos para una respuesta normal. Si un modelo falla en runtime, Safe Mode activa fallback local breve en vez de encadenar intentos pesados.

## Benchmarks usados

Benchmark local con prompt corto y limites seguros:

- `qwen2.5:1.5b`: OK, primer token 7726 ms, total 7980 ms.
- `aester-fast:latest`: OK, primer token 1058 ms, total 1472 ms.
- `aester-normal:latest`: OK, primer token 11741 ms, total 12409 ms.
- `phi3:mini`: OK, primer token 11632 ms, total 12249 ms.
- `qwen2.5:3b`: timeout de primer token.
- `qwen2.5-coder:3b`: timeout de primer token.
- Modelos 7B/8B/VL: timeout o demasiado pesados para default.

Durante prueba real, `aester-fast:latest` tuvo un arranque frio que supero 12s de primer token. Se ajusto el cerebro rapido a 20s total / 18s primer token para respetar el presupuesto rapido sin pasar a modelos pesados.

## Endpoints nuevos

### `GET /api/brain/status`

Devuelve:

- modo activo;
- Council Mode;
- estadisticas runtime;
- configuracion resumida;
- seleccion default;
- health de Ollama;
- estado del proceso Ollama gestionado.

### `GET /api/brain/models`

Devuelve:

- modelos instalados en Ollama;
- configuracion declarativa de cerebros;
- errores breves si Ollama no responde.

### `POST /api/brain/mode`

Body:

```json
{ "mode": "auto" }
```

Modos validos:

```text
auto, local, fast, balanced, technical, research, deep
```

### `POST /api/brain/test`

Body sin ejecutar modelo:

```json
{ "message": "revisa este bug de python", "execute": false }
```

Devuelve la ruta, el cerebro seleccionado y el estado de Ollama.

Body ejecutando:

```json
{ "message": "responde en una frase corta", "execute": true }
```

Ejecuta el flujo real de `handleAesterChat`.

## Gestion de Ollama

Variables agregadas:

```text
AESTER_OLLAMA_HOST=http://127.0.0.1:11434
AESTER_MANAGE_OLLAMA=true
AESTER_START_OLLAMA_ON_LAUNCH=true
AESTER_OLLAMA_KEEP_AFTER_CLOSE=true
```

Backend:

- `server/aester/ollama-process.js` verifica si Ollama ya esta online.
- Si no esta online y encuentra `ollama.exe`, intenta iniciar `ollama serve`.
- Si no puede iniciar Ollama, Aester no cae: conserva fallback local.

Desktop:

- `desktop_app/main.py` lee `.env`.
- Antes de iniciar backend/frontend intenta levantar Ollama si corresponde.
- Si Ollama no existe o tarda, registra log y continua.

Logs:

```text
data/aester/logs/ollama_process.log
data/aester/logs/desktop_ollama.out.log
```

## Integracion con core

`handleAesterChat` ahora:

1. mantiene Ultra Fast local para frases simples conocidas;
2. rutea memoria/herramientas como antes;
3. consulta estado de Ollama;
4. selecciona un cerebro con `selectBrain`;
5. si Ollama esta offline/local-only, responde con fallback local breve;
6. si Ollama esta disponible, llama a un solo modelo seleccionado;
7. registra resultado en `data/aester/brain/state.json`.

El chat conserva compatibilidad. `POST /api/chat` acepta opcionalmente `brainMode`, pero la UI actual puede ignorarlo.

## Pruebas realizadas

Comandos:

```powershell
npm run build
node --check .\server\aester\brain\multi_brain.js
node --check .\server\aester\ollama-process.js
node --check .\server\routes\brain.js
node --check .\server\aester\core.js
node --check .\server\routes\chat.js
node --check .\server\index.js
python -m py_compile .\desktop_app\main.py
python .\desktop_app\main.py --check
```

Resultados:

- `npm run build`: OK.
- `desktop_app/main.py --check`: OK.
- `/api/status`: OK.
- `/api/model-status`: OK.
- `/api/brain/status`: OK.
- `/api/brain/models`: OK.
- `/api/brain/mode`: OK.
- `/api/brain/test`: OK.
- Chat real con `brainMode=auto`: OK, modelo `aester-fast:latest`, proveedor `OLLAMA`, 3475 ms.
- UI en `http://127.0.0.1:8001/`: carga con titulo `Aester`.
- Canvas del orbe presente.
- Input presente y editable.
- `body` con opacity `1`, filter `none`, pointer events `auto`.
- Consola del navegador: sin errores capturados.

## Estado final

Aester queda con Multi-Brain en modo seguro:

- modo activo: `auto`;
- Council Mode: apagado;
- un solo modelo por respuesta normal;
- `qwen2.5:1.5b` sigue siendo el cerebro normal;
- modelos 3B/coder/deep no se usan por defecto;
- Ollama se gestiona en segundo plano si esta disponible;
- si Ollama esta offline o lento, Aester no se cae y vuelve a fallback local;
- la interfaz, el orbe, colores, layout, input, microfono y paneles no fueron redisenados.

## Pendiente futuro

- Activar `technical` o `deep` solo si el usuario confirma tolerar respuestas mas lentas.
- Council Mode debe seguir apagado hasta una fase especifica de validacion.
- Si se quiere aun mas velocidad, evaluar un modelo menor a 2B, por ejemplo `qwen2.5:0.5b`, solo con confirmacion previa.
