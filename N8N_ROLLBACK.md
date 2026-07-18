# Rollback de la recuperación n8n

Ejecutar desde `D:\Aester\Aester_Activo`. No usar `--all`.

## 1. Detener n8n antes de restaurar

```powershell
$listener = Get-NetTCPConnection -LocalPort 5678 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
if ($listener) { Stop-Process -Id $listener.OwningProcess -Force }
```

## 2. Restaurar los workflows exportados

Esto devuelve los cinco workflows y sus estados activos/inactivos capturados antes de Codex.

```powershell
n8n import:workflow --separate --input="D:\Aester\Aester_Activo\integrations\n8n_backups\pre_codex_recovery_20260711_164839" --activeState=fromJson
```

El webhook anterior era `POST /webhook/aester-action` en el ID `aeccb8e4-0c68-4fe7-8f70-1af0835be4d9`. El export previo ya contiene esa configuración y deja `Aester Main Orchestrator` inactivo, tal como estaba.

## 3. Restaurar SQLite completo si el import no basta

La copia protegida está fuera del repositorio y su SHA-256 esperado es `21966866353EADF83C1801A4DA6E1FEEF83321B0F97B9D5368894949FB8DC71F`.

```powershell
$db = "C:\Users\salaz\.n8n\database.sqlite"
$backup = "C:\Users\salaz\.n8n\backups\pre_codex_recovery_20260711_164839\database.sqlite"
Get-FileHash -Algorithm SHA256 -LiteralPath $backup
Copy-Item -LiteralPath $db -Destination "C:\Users\salaz\.n8n\backups\before_rollback_$(Get-Date -Format yyyyMMdd_HHmmss).sqlite"
Copy-Item -LiteralPath $backup -Destination $db -Force
```

## 4. Revertir código y JSON versionados

```powershell
git switch codex/n8n-recovery-and-hardening
git revert c7b70f8 3c1a8b3 92c54d3
```

Los commits son, respectivamente: unificación del orquestador, contrato/backend y respaldo inicial. El commit de documentación puede revertirse por separado si se desea eliminar solo los informes.

## 5. Volver al webhook anterior sin restaurar toda la base

```powershell
n8n unpublish:workflow --id="AesterMainOrchestrator_344674767d"
n8n publish:workflow --id="aeccb8e4-0c68-4fe7-8f70-1af0835be4d9"
```

Después, restaurar la versión previa de `server/aester/n8n-client.js` mediante `git revert 3c1a8b3` o desde el commit `b1f212b` si se desea retirar toda la capa añadida.

## 6. Reiniciar con la arquitectura existente

El trigger de Telegram necesita `WEBHOOK_URL` HTTPS. Usar el iniciador existente, que levanta Cloudflare Quick Tunnel con `NODE_OPTIONS=--use-system-ca`:

```powershell
powershell -ExecutionPolicy Bypass -File "D:\Aester\Aester_Activo\scripts\Iniciar_Aester_Total.ps1"
```

