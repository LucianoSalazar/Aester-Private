param(
    [switch]$Remove
)

$ErrorActionPreference = "Stop"
$TaskName = "Aester Presence"
$ProjectRoot = Split-Path -Parent $PSScriptRoot
$Launcher = Join-Path $ProjectRoot "aester_presence.py"
$Python = (Get-Command python.exe -ErrorAction Stop).Source
$Pythonw = Join-Path (Split-Path -Parent $Python) "pythonw.exe"

if ($Remove) {
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
    Write-Output "Tarea '$TaskName' eliminada."
    exit 0
}

if (-not (Test-Path -LiteralPath $Pythonw)) {
    throw "No se encontró pythonw.exe junto a $Python"
}
if (-not (Test-Path -LiteralPath $Launcher)) {
    throw "No se encontró $Launcher"
}

$Action = New-ScheduledTaskAction `
    -Execute $Pythonw `
    -Argument ('"{0}"' -f $Launcher) `
    -WorkingDirectory $ProjectRoot
$Trigger = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$Settings = New-ScheduledTaskSettingsSet `
    -AllowStartIfOnBatteries `
    -DontStopIfGoingOnBatteries `
    -ExecutionTimeLimit ([TimeSpan]::Zero) `
    -MultipleInstances IgnoreNew

Register-ScheduledTask `
    -TaskName $TaskName `
    -Action $Action `
    -Trigger $Trigger `
    -Settings $Settings `
    -Description "Inicia Aester Presence al abrir sesión, sin consola visible." `
    -Force | Out-Null

Write-Output "Tarea '$TaskName' instalada para $env:USERNAME usando pythonw.exe."
