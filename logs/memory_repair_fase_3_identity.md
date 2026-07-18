# Fase 3 — Identidad canónica y descontaminación

Fecha: 2026-07-16
Rama: `memoria-repair-fase-3-identity`
Backup previo: `D:\Aester\Backups\memory-repair-fase-3-2026-07-16_163712`

## Resultado

- La única fuente canónica del nombre visible quedó en `config/identity.json`.
- El usuario válido es `luciano-local`, con nombre `Luciano` y apodo `Lucho`.
- Un `user_id` ausente, heredado (`local-user`, `luciano`) o desconocido no obtiene nombre, apodo ni perfil.
- La UI consulta `/api/memory/identity` y envía el `user_id` canónico junto con un `session_id` efímero; no contiene el nombre hardcodeado en el payload del chat.
- Se eliminaron los literales de identidad de prompts, respuestas deterministas, memoria activa, metadatos de herramientas y locuciones del frontend.
- Se saneó el turno histórico contaminado que comenzaba con `Maximo,` y otro turno de prueba que había introducido `Luciano` sin compuerta de identidad.
- El sanitizador elimina el vocativo contaminado y los nombres registrados cuando la identidad no está verificada.

## Auditoría

Comando:

```powershell
$env:NODE_NO_WARNINGS='1'; node scripts/audit_identity_contamination.mjs
```

Resultado: `match_count: 0`.

- `data/aester/memory/chroma/chroma.sqlite3`: 0 coincidencias.
- `data/aester/memory/executive_memory.sqlite`: 0 coincidencias.
- Fuentes runtime y JSON activos: 0 vocativos `Maximo/Máximo,` y 0 nombres visibles fuera del registro canónico.
- Los respaldos, archivos `.bak` y `_deprecated` se conservaron deliberadamente como evidencia histórica y no forman parte del runtime.
- No se inspeccionó almacenamiento privado del navegador. La revisión del código confirmó que la identidad se obtiene del endpoint canónico y se mantiene solamente en memoria de la pestaña.

## Validación automática

```text
node --test server/aester/tests/identity_registry.test.js
4/4 OK

node --test server/aester/tests/conversation_identity.test.js server/aester/tests/deep_identity.test.js server/aester/tests/memory_commands.test.js
3/3 archivos OK

node scripts/cognitive_golden_suite.mjs --runs=1 --output=reports/cognitive/golden_phase3_identity.json
20/20 OK
```

La suite dorada terminó con 0 falsos positivos periodísticos, 0 uso web para memoria, 0 confirmaciones falsas de memoria, 0 filtraciones de memoria cruda y 0 falsos fallbacks de motor lento.

## Validación de API y UI real

API:

- `user_id=intruso-local` + `Sabes quien soy` → respuesta neutral: no atribuye nombre ni perfil.
- sin `user_id` + `Sabes quien soy` → misma respuesta neutral.
- `user_id=luciano-local` + `Sabes quien soy` → reconoce `Luciano` desde el registro canónico.

UI real en `http://127.0.0.1:8001/`:

- `Sabes quien soy` → `Obvio, Luciano...`; ruta `personal_identity`, modelo `aester-memory-engine`.
- Regresión estable: `Tengo muchas ideas para mejorar Aester...` → consejo determinista completo, sin `Maximo` ni otro nombre incorrecto.
- La variante libre `Dime una verdad incómoda...` agotó el timeout del modelo local y no produjo texto contaminado. Se documenta como latencia del motor, no como fallo de identidad.

## Decisiones de integración

- Se mantuvieron intactos Presence, voz, hotword, STT, n8n y sus conexiones.
- `index.html` y `src/config/agent.json` tenían cambios visuales paralelos previos. Se aplicó en el working tree la neutralización de sus literales, pero no se incorporan completos al commit de esta fase para no apropiarse del trabajo visual paralelo.
- Las coincidencias españolas `máximo/máxima` usadas como concepto cuantitativo no son nombres y se conservan.
