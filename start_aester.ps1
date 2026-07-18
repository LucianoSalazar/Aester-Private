$ErrorActionPreference = "Stop"
Set-Location -LiteralPath $PSScriptRoot

Write-Host "Iniciando Aester como aplicacion de escritorio..."

$mutexCreated = $false
$aesterStartMutex = New-Object System.Threading.Mutex($true, "AesterDesktopStartMutex", [ref]$mutexCreated)

if (-not $mutexCreated) {
    Write-Host "Aester Desktop ya esta abierto o arrancando. No se inicia otra ventana."
    try {
        $shell = New-Object -ComObject WScript.Shell
        [void]$shell.AppActivate("Aester")
    } catch {}
    exit 0
}

if (-not $env:AESTER_OLLAMA_HOST) { $env:AESTER_OLLAMA_HOST = "http://127.0.0.1:11434" }
if (-not $env:AESTER_MANAGE_OLLAMA) { $env:AESTER_MANAGE_OLLAMA = "true" }
if (-not $env:AESTER_START_OLLAMA_ON_LAUNCH) { $env:AESTER_START_OLLAMA_ON_LAUNCH = "true" }
if (-not $env:AESTER_OLLAMA_KEEP_AFTER_CLOSE) { $env:AESTER_OLLAMA_KEEP_AFTER_CLOSE = "true" }
if (-not $env:AESTER_BRAIN_MODE) { $env:AESTER_BRAIN_MODE = "auto" }
if (-not $env:AESTER_COUNCIL_MODE) { $env:AESTER_COUNCIL_MODE = "false" }

function Test-AesterPython {
    param([string]$Command, [string[]]$Arguments)
    try {
        $allArgs = @($Arguments) + @("-c", "import PySide6, requests, psutil")
        & $Command @allArgs *> $null
        return $LASTEXITCODE -eq 0
    } catch {
        return $false
    }
}

$pythonCommand = $null
$pythonArgs = @()

if (Get-Command python -ErrorAction SilentlyContinue) {
    if (Test-AesterPython -Command "python" -Arguments @()) {
        $pythonCommand = "python"
    }
}

if (-not $pythonCommand -and (Get-Command py -ErrorAction SilentlyContinue)) {
    if (Test-AesterPython -Command "py" -Arguments @("-3")) {
        $pythonCommand = "py"
        $pythonArgs = @("-3")
    }
}

if (-not $pythonCommand) {
    Write-Host "ERROR: No se encontro un Python con las dependencias de Aester."
    Write-Host "Ejecuta:"
    Write-Host "pip install -r desktop_app\requirements.txt"
    exit 1
}

& $pythonCommand @pythonArgs "desktop_app\main.py" @args
$exitCode = $LASTEXITCODE

if ($exitCode -ne 0) {
    Write-Host ""
    Write-Host "Aester se cerro con error. Revisa data\aester\logs\desktop_app.log"
}

try {
    $aesterStartMutex.ReleaseMutex()
    $aesterStartMutex.Dispose()
} catch {}

exit $exitCode
