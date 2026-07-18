# Rollback de la configuracion Ollama

Fecha: 2026-07-11

## Copia previa verificada

La copia previa a esta tarea esta en:

`C:\Users\salaz\.codex\aester-brain-audit\pre-final-20260711-170944`

Contiene `.env`, `.env.example`, `models.json`, `multi_brain.js`, `ollama.js`, `core.js` y el estado Git inicial. El `prompt_builder.js` anterior esta disponible en el backup protegido de solo lectura:

`D:\Aester\Aester_Activo\backups\aester_ui_closure_20260710_203356\server\aester\conversation\prompt_builder.js`

El `n8n_web_search.js` anterior esta en:

`D:\Aester\Aester_Activo\backups\aester_ui_closure_20260710_203356\server\aester\tools\n8n_web_search.js`

## Rollback recomendado por archivos

Cerrar Aester y ejecutar en PowerShell:

```powershell
$root = 'D:\Aester\Aester_Activo'
$snap = 'C:\Users\salaz\.codex\aester-brain-audit\pre-final-20260711-170944'

Copy-Item -LiteralPath "$snap\.env" -Destination "$root\.env" -Force
Copy-Item -LiteralPath "$snap\.env.example" -Destination "$root\.env.example" -Force
Copy-Item -LiteralPath "$snap\server\aester\config\models.json" -Destination "$root\server\aester\config\models.json" -Force
Copy-Item -LiteralPath "$snap\server\aester\brain\multi_brain.js" -Destination "$root\server\aester\brain\multi_brain.js" -Force
Copy-Item -LiteralPath "$snap\server\aester\ollama.js" -Destination "$root\server\aester\ollama.js" -Force
Copy-Item -LiteralPath "$snap\server\aester\core.js" -Destination "$root\server\aester\core.js" -Force
Copy-Item -LiteralPath "$root\backups\aester_ui_closure_20260710_203356\server\aester\conversation\prompt_builder.js" -Destination "$root\server\aester\conversation\prompt_builder.js" -Force
Copy-Item -LiteralPath "$root\backups\aester_ui_closure_20260710_203356\server\aester\tools\n8n_web_search.js" -Destination "$root\server\aester\tools\n8n_web_search.js" -Force
```

Luego eliminar solo los dos archivos nuevos del guard, despues de verificar sus rutas exactas:

```powershell
$guard = (Resolve-Path 'D:\Aester\Aester_Activo\server\aester\brain\conversation_route_guard.js').Path
$guardTest = (Resolve-Path 'D:\Aester\Aester_Activo\server\aester\tests\conversation_route_guard.test.js').Path
if ($guard.StartsWith('D:\Aester\Aester_Activo\server\aester\') -and $guardTest.StartsWith('D:\Aester\Aester_Activo\server\aester\')) {
  Remove-Item -LiteralPath $guard, $guardTest -Force
}
```

Reiniciar el backend y verificar:

```powershell
Set-Location 'D:\Aester\Aester_Activo'
node --check .\server\aester\ollama.js
node --check .\server\aester\core.js
node --env-file=.env .\server\index.js
```

## Variables anteriores

La copia previa restaura, entre otras, estas selecciones:

```env
AESTER_FAST_MODEL=aester-fast:latest
AESTER_SMART_MODEL=aester-normal:latest
AESTER_CHAT_STABILIZATION_MODE=true
AESTER_OLLAMA_NUM_CTX=1024
AESTER_OLLAMA_NUM_PREDICT=120
AESTER_OLLAMA_KEEP_ALIVE=5m
AESTER_OLLAMA_TIMEOUT=120
AESTER_FAST_TIMEOUT_MS=20000
AESTER_NORMAL_TIMEOUT_MS=180000
AESTER_DEEP_TIMEOUT_MS=180000
AESTER_OLLAMA_MAX_ATTEMPTS=1
```

## Volver al commit inicial sin reset destructivo

El commit inicial de referencia es:

`b1f212b82b35a3537448193a2ebf8b9ff6b7f40b`

No se recomienda `reset --hard`, porque el proyecto ya tenia muchos cambios sin commit. Para inspeccionar el estado inicial sin tocar el working tree:

```powershell
git -C 'D:\Aester\Aester_Activo' show --stat b1f212b82b35a3537448193a2ebf8b9ff6b7f40b
git -C 'D:\Aester\Aester_Activo' diff b1f212b82b35a3537448193a2ebf8b9ff6b7f40b..codex/ollama-final-brain-selection -- server/aester .env.example
```

Para deshacer los commits en una rama nueva, preservar primero el snapshot y usar `git revert` con revision manual; no ejecutar el revert automatico sobre el arbol sucio, porque varios archivos ya existian como no rastreados antes de esta tarea.

## Descargar modelos de RAM

```powershell
ollama stop qwen2.5:1.5b
ollama stop qwen2.5:3b
ollama stop aester-fast:latest
```

No se borra ningun modelo del disco.
