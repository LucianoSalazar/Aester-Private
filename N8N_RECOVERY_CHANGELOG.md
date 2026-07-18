# Changelog de recuperación n8n

## Respaldo y auditoría

- Se exportaron los cinco workflows antes de modificar la instancia.
- Se copió SQLite en `C:\Users\salaz\.n8n\backups\pre_codex_recovery_20260711_164839\database.sqlite`.
- SHA-256 de la copia: `21966866353EADF83C1801A4DA6E1FEEF83321B0F97B9D5368894949FB8DC71F`.

## Backend local

- `action_router.js`: acepta `parameters`, `params` y el alias legado `payload`; conserva tipos y rechaza strings, arrays o null.
- `routes/actions.js`: devuelve 404 para `UNKNOWN_ACTION`, 409 para confirmación y 400 para solicitud inválida.
- `confirmation_guard.js`: solo `confirmed === true` autoriza; la vista previa conserva parámetros.
- `folder_actions.js` y `word_creator.js`: dry-run sin escrituras.
- Idempotencia en memoria por `request_id`, fingerprint y ventana de 10 minutos para acciones con efectos.
- `n8n-client.js`: lista blanca sincronizada con el registro local, conserva request ID, propaga confirmación y maneja n8n offline sin congelar.

## n8n

- El webhook de acciones se integró en el ID original `AesterMainOrchestrator_344674767d`.
- Se preservó el lienzo original y se añadieron nodos `Action API - *` con validación, whitelist, confirmación, dry-run, timeouts, normalización y status HTTP explícitos.
- Clima migró de wttr.in a geocodificación/pronóstico Open-Meteo sin credenciales y con timeouts.
- Google Bridge conserva las credenciales existentes y añadió `calendar_delete` para limpieza de pruebas.
- Las respuestas Google exigen IDs verificables; un cuerpo vacío o una credencial inválida devuelve 503 `INTEGRATION_NOT_CONFIGURED`.
- El workflow de Antigravity se renombró como archivado y se despublicó. No se borró.
- No se usó `--all`, no se editó SQLite directamente y no se recreó ninguna credencial.

## Archivos modificados por Codex

- `server/aester/n8n-client.js`
- `server/aester/actions/action_router.js`
- `server/aester/actions/confirmation_guard.js`
- `server/aester/actions/folder_actions.js`
- `server/aester/actions/word_creator.js`
- `server/aester/tests/safe_actions.test.js`
- `server/routes/actions.js`
- `scripts/generate_n8n_orchestrator.js`
- `scripts/generate_n8n_google_bridge.js`
- `scripts/generate_n8n_archived_duplicate.js`
- `integrations/n8n_main_orchestrator.json`
- `integrations/n8n_google_workspace_cloud_bridge.json`
- `integrations/n8n_archived/antigravity_action_orchestrator.json`
- Documentación y exports bajo `integrations/n8n_backups/pre_codex_recovery_20260711_164839`.

No se modificaron por esta recuperación la interfaz, intro, avatar, animaciones, voz, prompts, Ollama, modelos ni backups preexistentes. El worktree ya contenía cambios ajenos en esas áreas y quedaron fuera de stage.

