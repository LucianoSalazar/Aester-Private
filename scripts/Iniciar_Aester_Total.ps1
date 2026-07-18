$ErrorActionPreference = "Stop"

# Unico iniciador autorizado. Evita conservar un camino alternativo que vuelva a
# publicar el puerto 5678 de n8n por Cloudflare.
$controlCenter = Join-Path $PSScriptRoot "Iniciar_Aester_Total_ControlCenter.ps1"
if (-not (Test-Path -LiteralPath $controlCenter)) {
    throw "No se encontro el Control Center seguro: $controlCenter"
}

& powershell.exe -NoProfile -ExecutionPolicy Bypass -File $controlCenter
exit $LASTEXITCODE
