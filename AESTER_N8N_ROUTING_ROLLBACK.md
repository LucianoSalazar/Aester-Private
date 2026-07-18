# Rollback: routing Aester → n8n

## Opción recomendada: revertir solo los commits de esta tarea

Desde `D:\Aester\Aester_Activo`, con el trabajo del usuario guardado:

```powershell
git switch codex/aester-n8n-tool-routing
git log --oneline --grep="Aester tool routing\|n8n actions\|web search.*specialized\|local fallback.*n8n\|Aester to n8n\|routing recovery"
git revert <hash-docs> <hash-tests> <hash-fallback> <hash-web-search> <hash-router> <hash-audit>
```

Reemplazar los marcadores por los hashes indicados en el informe final, en orden inverso al de creación. `git revert` preserva historia y no usa `reset --hard`.

## Restauración selectiva sin tocar cambios ajenos

Si todavía no se publicaron los commits, restaurar únicamente los archivos de routing desde el commit inicial:

```powershell
git restore --source=3f700c8 -- server/aester/n8n-client.js server/aester/tools/n8n_web_search.js
git restore --source=27fd1fe -- server/aester/core.js server/routes/chat.js
```

Los archivos nuevos de esta tarea deben eliminarse solo después de confirmar que no contienen trabajo ajeno:

```powershell
Remove-Item -LiteralPath server/aester/tests/aester_n8n_routing.test.js
Remove-Item -LiteralPath AESTER_N8N_ROUTING_AUDIT.md,AESTER_N8N_ROUTING_CHANGELOG.md,AESTER_N8N_ROUTING_TEST_REPORT.md,AESTER_N8N_ROUTING_ROLLBACK.md
```

`action-registry.js`, `brain/router.js` y `tools.js` ya formaban parte del baseline local no versionado antes de esta tarea; no se deben borrar completos. Para revertirlos, eliminar únicamente los bloques identificados en el changelog o aplicar los reversos de los commits de routing.

## Verificación posterior

```powershell
git status --short
node server/aester/tests/web_search_routing.test.js
```

No se requiere ni se autoriza tocar workflows, base de n8n, secretos o credenciales para este rollback.
