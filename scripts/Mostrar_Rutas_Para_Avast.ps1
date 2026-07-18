$ErrorActionPreference = "Stop"
$Host.UI.RawUI.WindowTitle = "AESTER - RUTAS SEGURAS PARA AVAST"

$AesterRoot = "D:\Aester\Aester_Activo"
$Files = @(
    "D:\Aester\Aester_Activo\Iniciar_Aester_Total.bat",
    "D:\Aester\Aester_Activo\Iniciar_Aester_Total_DEBUG.bat",
    "D:\Aester\Aester_Activo\scripts\Iniciar_Aester_Total_ControlCenter.ps1",
    "D:\Aester\Aester_Activo\scripts\Iniciar_Aester_Total.ps1",
    "C:\Users\salaz\OneDrive\Desktop\Aester.lnk"
)

Write-Host "AESTER - RUTAS SEGURAS PARA AVAST" -ForegroundColor Cyan
Write-Host "---------------------------------" -ForegroundColor DarkCyan
Write-Host ""
Write-Host "Este helper NO modifica Avast. Solo muestra rutas, hashes y procesos esperados." -ForegroundColor Yellow
Write-Host ""

Write-Host "Rutas recomendadas para excepcion puntual:" -ForegroundColor Green
Write-Host "  D:\Aester\Aester_Activo"
foreach ($file in $Files) {
    if (Test-Path -LiteralPath $file) {
        Write-Host "  $file"
    }
}

Write-Host ""
Write-Host "Binarios esperados:" -ForegroundColor Green
foreach ($commandName in @("cloudflared.exe", "node.exe", "npx.cmd")) {
    $command = Get-Command $commandName -ErrorAction SilentlyContinue
    if ($command -and $command.Source) {
        Write-Host "  $commandName -> $($command.Source)"
    } else {
        Write-Host "  $commandName -> no encontrado en PATH" -ForegroundColor Yellow
    }
}

Write-Host ""
Write-Host "Hashes SHA256 de archivos del starter:" -ForegroundColor Green
foreach ($file in $Files) {
    if (Test-Path -LiteralPath $file -PathType Leaf) {
        $hash = Get-FileHash -LiteralPath $file -Algorithm SHA256
        Write-Host "  $($hash.Hash)  $file"
    }
}

Write-Host ""
Write-Host "Procesos esperados al iniciar Aester:" -ForegroundColor Green
Write-Host "  powershell.exe  - Control Center visible"
Write-Host "  cloudflared.exe - Quick Tunnel hacia n8n local"
Write-Host "  node.exe        - n8n via npx"
Write-Host "  Aester Desktop  - acceso directo local"

Write-Host ""
Write-Host "Puertos esperados:" -ForegroundColor Green
Write-Host "  5678 - n8n editor/webhooks"
Write-Host "  5679 - task broker interno de n8n, si n8n lo abre"
Write-Host "  9999 - backend local de Aester, si ya esta activo"

Write-Host ""
Write-Host "No agregues excepciones a todo C:\ ni a todo D:\. No desactives Avast completo." -ForegroundColor Yellow
Write-Host ""
$answer = Read-Host "Escribe ABRIR para abrir la carpeta D:\Aester\Aester_Activo, o Enter para salir"
if ($answer -eq "ABRIR") {
    Start-Process explorer.exe -ArgumentList $AesterRoot
}
