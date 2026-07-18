$ErrorActionPreference = "Stop"

$Host.UI.RawUI.WindowTitle = "AESTER TOTAL CONTROL CENTER"

$AesterRoot = "D:\Aester\Aester_Activo"
$RuntimeDir = Join-Path $AesterRoot "runtime"
$LogsDir = Join-Path $AesterRoot "logs\startup"
$DocsDir = Join-Path $AesterRoot "docs"

$CloudflareLog = Join-Path $LogsDir "cloudflare-startup.log"
$N8nLog = Join-Path $LogsDir "n8n-startup.log"
$GatewayLog = Join-Path $LogsDir "secure-gateway-startup.log"
$AesterLog = Join-Path $LogsDir "aester-startup.log"
$SummaryLog = Join-Path $LogsDir "startup-summary.log"
$CloudflareUrlFile = Join-Path $RuntimeDir "cloudflare_url.txt"

$N8nLocalUrl = "http://127.0.0.1:5678"
$GatewayLocalUrl = "http://127.0.0.1:8787"
$TunnelTarget = $GatewayLocalUrl
$AesterShortcut = "C:\Users\salaz\OneDrive\Desktop\Aester.lnk"
$RequiredWorkflows = @("Aester Main Orchestrator", "Aester Web Search")

$script:CloudflareProcess = $null
$script:N8nProcess = $null
$script:GatewayProcess = $null
$script:AesterLaunchStatus = "pendiente"
$script:CloudflareUrl = ""
$script:N8nReady = $false
$script:GatewayReady = $false
$script:TelegramStatus = "pendiente"
$script:WorkflowStatus = @{}
$script:EventSubscriptions = @()
$script:ShutdownRequested = $false

foreach ($workflow in $RequiredWorkflows) {
    $script:WorkflowStatus[$workflow] = "pendiente"
}

function Initialize-ControlCenterFolders {
    foreach ($path in @($RuntimeDir, $LogsDir, $DocsDir)) {
        if (-not (Test-Path -LiteralPath $path)) {
            New-Item -ItemType Directory -Force -Path $path | Out-Null
        }
    }
}

function Reset-ControlCenterLogs {
    $header = "=== Aester Total Control Center - {0} ===" -f (Get-Date -Format "yyyy-MM-dd HH:mm:ss")
    Set-Content -LiteralPath $SummaryLog -Value $header -Encoding UTF8
    Set-Content -LiteralPath $CloudflareLog -Value $header -Encoding UTF8
    Set-Content -LiteralPath $N8nLog -Value $header -Encoding UTF8
    Set-Content -LiteralPath $GatewayLog -Value $header -Encoding UTF8
    Set-Content -LiteralPath $AesterLog -Value $header -Encoding UTF8
}

function Write-Summary {
    param(
        [Parameter(Mandatory = $true)][string]$Message,
        [ValidateSet("INFO", "OK", "WARN", "ERROR")][string]$Level = "INFO"
    )

    $line = "[{0}] [{1}] {2}" -f (Get-Date -Format "yyyy-MM-dd HH:mm:ss"), $Level, $Message
    Add-Content -LiteralPath $SummaryLog -Value $line -Encoding UTF8
}

function Write-PanelLine {
    param(
        [string]$Text = "",
        [ConsoleColor]$Color = [ConsoleColor]::Gray
    )

    Write-Host $Text -ForegroundColor $Color
}

function Get-CommandPathStrict {
    param(
        [Parameter(Mandatory = $true)][string]$CommandName,
        [Parameter(Mandatory = $true)][string]$MissingMessage
    )

    $command = Get-Command $CommandName -ErrorAction SilentlyContinue
    if (-not $command -or -not $command.Source) {
        throw $MissingMessage
    }
    return $command.Source
}

function Join-ProcessArguments {
    param([string[]]$Arguments)

    $escaped = foreach ($argument in $Arguments) {
        if ($argument -match '[\s"]') {
            '"' + ($argument -replace '"', '\"') + '"'
        } else {
            $argument
        }
    }
    return ($escaped -join " ")
}

function Assert-CommandWorks {
    param(
        [Parameter(Mandatory = $true)][string]$FilePath,
        [Parameter(Mandatory = $true)][string[]]$Arguments,
        [Parameter(Mandatory = $true)][string]$ErrorMessage
    )

    $processInfo = New-Object System.Diagnostics.ProcessStartInfo
    $processInfo.FileName = $FilePath
    $processInfo.Arguments = Join-ProcessArguments -Arguments $Arguments
    $processInfo.WorkingDirectory = $AesterRoot
    $processInfo.UseShellExecute = $false
    $processInfo.RedirectStandardOutput = $true
    $processInfo.RedirectStandardError = $true
    $processInfo.CreateNoWindow = $true

    $process = New-Object System.Diagnostics.Process
    $process.StartInfo = $processInfo
    [void]$process.Start()
    $process.WaitForExit(20000) | Out-Null
    if (-not $process.HasExited) {
        try { $process.Kill() } catch {}
        throw $ErrorMessage
    }
    if ($process.ExitCode -ne 0) {
        throw $ErrorMessage
    }
}

function Test-N8nPortFree {
    $connections = Get-NetTCPConnection -LocalPort 5678 -ErrorAction SilentlyContinue |
        Where-Object { $_.State -eq "Listen" }

    if ($connections) {
        $processes = foreach ($connection in $connections) {
            $process = Get-Process -Id $connection.OwningProcess -ErrorAction SilentlyContinue
            if ($process) {
                "{0} (PID {1})" -f $process.ProcessName, $process.Id
            } else {
                "PID {0}" -f $connection.OwningProcess
            }
        }
        $details = ($processes | Sort-Object -Unique) -join ", "
        throw "El puerto 5678 ya esta ocupado. Puede que n8n ya este corriendo. Proceso detectado: $details. Cierra esa instancia y vuelve a ejecutar el Control Center."
    }
}

function Test-GatewayPortFree {
    $connections = Get-NetTCPConnection -LocalPort 8787 -ErrorAction SilentlyContinue |
        Where-Object { $_.State -eq "Listen" }
    if ($connections) {
        $ids = ($connections | Select-Object -ExpandProperty OwningProcess -Unique) -join ", "
        throw "El puerto seguro 8787 ya esta ocupado (PID: $ids). Cierra el Gateway anterior y vuelve a ejecutar el Control Center."
    }
}

function Add-ProcessOutputLogger {
    param(
        [Parameter(Mandatory = $true)][System.Diagnostics.Process]$Process,
        [Parameter(Mandatory = $true)][string]$Name,
        [Parameter(Mandatory = $true)][string]$LogPath
    )

    $stdoutId = "Aester.{0}.Stdout.{1}" -f $Name, ([guid]::NewGuid().ToString("N"))
    $stderrId = "Aester.{0}.Stderr.{1}" -f $Name, ([guid]::NewGuid().ToString("N"))
    $messageData = @{ Name = $Name; LogPath = $LogPath }

    $stdoutSub = Register-ObjectEvent -InputObject $Process -EventName OutputDataReceived -SourceIdentifier $stdoutId -MessageData $messageData -Action {
        if ($EventArgs.Data) {
            $line = "[{0}] {1}" -f (Get-Date -Format "HH:mm:ss"), $EventArgs.Data
            Add-Content -LiteralPath $Event.MessageData.LogPath -Value $line -Encoding UTF8
        }
    }

    $stderrSub = Register-ObjectEvent -InputObject $Process -EventName ErrorDataReceived -SourceIdentifier $stderrId -MessageData $messageData -Action {
        if ($EventArgs.Data) {
            $line = "[{0}] {1}" -f (Get-Date -Format "HH:mm:ss"), $EventArgs.Data
            Add-Content -LiteralPath $Event.MessageData.LogPath -Value $line -Encoding UTF8
        }
    }

    $script:EventSubscriptions += $stdoutSub
    $script:EventSubscriptions += $stderrSub
}

function Start-LoggedProcess {
    param(
        [Parameter(Mandatory = $true)][string]$Name,
        [Parameter(Mandatory = $true)][string]$FilePath,
        [Parameter(Mandatory = $true)][string[]]$Arguments,
        [Parameter(Mandatory = $true)][string]$LogPath,
        [hashtable]$Environment = @{}
    )

    Add-Content -LiteralPath $LogPath -Value ("=== {0} iniciado: {1} ===" -f $Name, (Get-Date -Format "yyyy-MM-dd HH:mm:ss")) -Encoding UTF8

    $processInfo = New-Object System.Diagnostics.ProcessStartInfo
    $processInfo.FileName = $FilePath
    $processInfo.Arguments = Join-ProcessArguments -Arguments $Arguments
    $processInfo.WorkingDirectory = $AesterRoot
    $processInfo.UseShellExecute = $false
    $processInfo.RedirectStandardOutput = $true
    $processInfo.RedirectStandardError = $true
    $processInfo.CreateNoWindow = $true

    foreach ($key in $Environment.Keys) {
        $processInfo.EnvironmentVariables[$key] = [string]$Environment[$key]
    }

    $process = New-Object System.Diagnostics.Process
    $process.StartInfo = $processInfo
    Add-ProcessOutputLogger -Process $process -Name $Name -LogPath $LogPath

    [void]$process.Start()
    $process.BeginOutputReadLine()
    $process.BeginErrorReadLine()

    Write-Summary "$Name iniciado como proceso hijo controlado. PID $($process.Id)." "OK"
    return $process
}

function Wait-CloudflareUrl {
    param([int]$TimeoutSeconds = 75)

    $regex = "https://[a-zA-Z0-9-]+\.trycloudflare\.com"
    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    while ((Get-Date) -lt $deadline) {
        if (Test-Path -LiteralPath $CloudflareLog) {
            $content = Get-Content -LiteralPath $CloudflareLog -Raw -ErrorAction SilentlyContinue
            $match = [regex]::Match($content, $regex)
            if ($match.Success) {
                return $match.Value.TrimEnd("/")
            }
        }
        Show-ControlPanel -Phase "Esperando URL Cloudflare..."
        Start-Sleep -Milliseconds 800
    }

    throw "Cloudflare no entrego una URL trycloudflare.com dentro de $TimeoutSeconds segundos."
}

function Wait-N8nReady {
    param([int]$TimeoutSeconds = 120)

    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    while ((Get-Date) -lt $deadline) {
        Update-WorkflowStatusFromLog

        if (Test-Path -LiteralPath $N8nLog) {
            $logText = Get-Content -LiteralPath $N8nLog -Raw -ErrorAction SilentlyContinue
            if ($logText -match "(?i)database.*not.*ready|database is not ready") {
                throw "n8n reporto 'Database not ready'. Espera unos segundos, cierra esta ventana y vuelve a intentar."
            }
            if ($logText -match "(?i)certificate|self[- ]signed|unable to verify|TLS") {
                Write-Summary "n8n reporto texto relacionado con certificado/TLS. NODE_OPTIONS=--use-system-ca --dns-result-order=ipv4first ya fue aplicado." "WARN"
            }
        }

        try {
            $response = Invoke-WebRequest -Uri $N8nLocalUrl -UseBasicParsing -TimeoutSec 3 -ErrorAction Stop
            if ($response.StatusCode -ge 200 -and $response.StatusCode -lt 500) {
                $script:N8nReady = $true
                $script:TelegramStatus = "listo para prueba"
                return $true
            }
        } catch {
            Show-ControlPanel -Phase "Esperando respuesta de n8n..."
            Start-Sleep -Seconds 2
        }
    }

    throw "n8n no respondio en $N8nLocalUrl dentro de $TimeoutSeconds segundos."
}

function Wait-GatewayReady {
    param([int]$TimeoutSeconds = 45)

    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    while ((Get-Date) -lt $deadline) {
        try {
            $response = Invoke-RestMethod -Uri "$GatewayLocalUrl/healthz" -TimeoutSec 3 -ErrorAction Stop
            if ($response.ok -eq $true -and $response.service -eq "aester-secure-gateway") {
                $script:GatewayReady = $true
                return $true
            }
        } catch {
            Show-ControlPanel -Phase "Esperando Aester Secure Gateway..."
            Start-Sleep -Seconds 1
        }
    }
    throw "Aester Secure Gateway no respondio en $GatewayLocalUrl. Revisa $GatewayLog."
}

function Test-PublicGatewaySurface {
    param([Parameter(Mandatory = $true)][string]$PublicUrl)

    $health = Invoke-RestMethod -Uri "$PublicUrl/healthz" -TimeoutSec 10 -MaximumRedirection 0 -ErrorAction Stop
    if ($health.ok -ne $true -or $health.service -ne "aester-secure-gateway") {
        throw "Cloudflare no termina en Aester Secure Gateway."
    }

    foreach ($blockedPath in @("/", "/rest/workflows", "/api/v1/workflows", "/webhook/aester-action")) {
        try {
            $response = Invoke-WebRequest -Uri ($PublicUrl + $blockedPath) -UseBasicParsing -TimeoutSec 10 -MaximumRedirection 0 -ErrorAction Stop
            if ($response.StatusCode -ne 404) {
                throw "Ruta indebida expuesta: $blockedPath (HTTP $($response.StatusCode))."
            }
        } catch {
            if ($_.Exception.Response -and [int]$_.Exception.Response.StatusCode -eq 404) {
                continue
            }
            throw
        }
    }
    Write-Summary "Superficie Cloudflare verificada: editor/API/admin y webhook n8n directo no estan expuestos." "OK"
}

function Set-TelegramSecureWebhook {
    param(
        [Parameter(Mandatory = $true)][string]$NodePath,
        [Parameter(Mandatory = $true)][string]$PublicUrl
    )

    $processInfo = New-Object System.Diagnostics.ProcessStartInfo
    $processInfo.FileName = $NodePath
    $processInfo.Arguments = Join-ProcessArguments -Arguments @("--use-system-ca", "--env-file=.env", "scripts/configure_telegram_webhook.js", $PublicUrl)
    $processInfo.WorkingDirectory = $AesterRoot
    $processInfo.UseShellExecute = $false
    $processInfo.RedirectStandardOutput = $true
    $processInfo.RedirectStandardError = $true
    $processInfo.CreateNoWindow = $true
    $process = New-Object System.Diagnostics.Process
    $process.StartInfo = $processInfo
    [void]$process.Start()
    $stdout = $process.StandardOutput.ReadToEnd()
    $stderr = $process.StandardError.ReadToEnd()
    $process.WaitForExit(20000) | Out-Null
    if (-not $process.HasExited) {
        try { $process.Kill() } catch {}
        throw "Telegram setWebhook excedio 20 segundos."
    }
    if ($process.ExitCode -ne 0) {
        throw "No se pudo configurar el webhook seguro de Telegram. Respuesta sin secretos: $($stderr.Trim())"
    }
    $result = $stdout | ConvertFrom-Json
    if ($result.ok -ne $true -or $result.webhook_path -ne "/webhook/telegram") {
        throw "Telegram no confirmo el webhook seguro."
    }
    $script:TelegramStatus = "webhook seguro configurado"
    Write-Summary "Webhook Telegram verificado en /webhook/telegram con secret_token oficial." "OK"
}

function Update-WorkflowStatusFromLog {
    if (-not (Test-Path -LiteralPath $N8nLog)) {
        return
    }

    $logText = Get-Content -LiteralPath $N8nLog -Raw -ErrorAction SilentlyContinue
    foreach ($workflow in $RequiredWorkflows) {
        $pattern = 'Activated workflow "' + [regex]::Escape($workflow) + '"'
        if ($logText -match $pattern) {
            $script:WorkflowStatus[$workflow] = "activo"
        }
    }
}

function Open-N8nEditor {
    Start-Process $N8nLocalUrl | Out-Null
    Write-Summary "Editor n8n abierto en $N8nLocalUrl." "OK"
}

function Start-AesterDesktop {
    if (-not (Test-Path -LiteralPath $AesterShortcut)) {
        throw "No se encontro el acceso directo de Aester: $AesterShortcut"
    }

    Add-Content -LiteralPath $AesterLog -Value ("[{0}] Abriendo acceso directo: {1}" -f (Get-Date -Format "HH:mm:ss"), $AesterShortcut) -Encoding UTF8
    Start-Process -FilePath $AesterShortcut | Out-Null
    $script:AesterLaunchStatus = "abierto desde acceso directo"
    Write-Summary "Aester Desktop abierto desde acceso directo." "OK"
}

function Get-LogTail {
    param(
        [Parameter(Mandatory = $true)][string]$Path,
        [int]$Count = 3
    )

    if (-not (Test-Path -LiteralPath $Path)) {
        return @()
    }

    return @(Get-Content -LiteralPath $Path -Tail $Count -ErrorAction SilentlyContinue)
}

function Get-ProcessStateText {
    param([System.Diagnostics.Process]$Process)

    if (-not $Process) {
        return "pendiente"
    }

    try {
        if ($Process.HasExited) {
            return "cerrado (exit $($Process.ExitCode))"
        }
        return "vivo (PID $($Process.Id))"
    } catch {
        return "estado desconocido"
    }
}

function Show-ControlPanel {
    param([string]$Phase = "")

    Clear-Host
    Write-PanelLine "AESTER TOTAL CONTROL CENTER" Cyan
    Write-PanelLine "--------------------------------" DarkCyan

    $cloudflareState = Get-ProcessStateText -Process $script:CloudflareProcess
    $n8nState = Get-ProcessStateText -Process $script:N8nProcess
    $gatewayState = Get-ProcessStateText -Process $script:GatewayProcess
    $n8nLocalState = if ($script:N8nReady) { "$N8nLocalUrl OK" } else { "$N8nLocalUrl pendiente" }

    Write-PanelLine ("[1] Cloudflare: {0}" -f $cloudflareState) $(if ($script:CloudflareProcess -and -not $script:CloudflareProcess.HasExited) { "Green" } else { "Yellow" })
    Write-PanelLine ("[2] URL detectada: {0}" -f $(if ($script:CloudflareUrl) { $script:CloudflareUrl } else { "pendiente" })) $(if ($script:CloudflareUrl) { "Green" } else { "Yellow" })
    Write-PanelLine ("[3] n8n: {0}" -f $n8nState) $(if ($script:N8nProcess -and -not $script:N8nProcess.HasExited) { "Green" } else { "Yellow" })
    Write-PanelLine ("[4] n8n local: {0}" -f $n8nLocalState) $(if ($script:N8nReady) { "Green" } else { "Yellow" })
    Write-PanelLine ("[5] Secure Gateway: {0}" -f $gatewayState) $(if ($script:GatewayReady) { "Green" } else { "Yellow" })
    Write-PanelLine ("[6] Aester Desktop: {0}" -f $script:AesterLaunchStatus) $(if ($script:AesterLaunchStatus -like "abierto*") { "Green" } else { "Yellow" })
    Write-PanelLine "[7] Workflows esperados:" Gray
    foreach ($workflow in $RequiredWorkflows) {
        $status = $script:WorkflowStatus[$workflow]
        Write-PanelLine ("    - {0}: {1}" -f $workflow, $status) $(if ($status -eq "activo") { "Green" } else { "Yellow" })
    }
    Write-PanelLine ("[8] Telegram/Gateway/n8n: {0}" -f $script:TelegramStatus) $(if ($script:TelegramStatus -eq "webhook seguro configurado") { "Green" } else { "Yellow" })

    if ($Phase) {
        Write-PanelLine ""
        Write-PanelLine ("Estado actual: {0}" -f $Phase) Cyan
    }

    Write-PanelLine ""
    Write-PanelLine "Logs recientes:" DarkCyan
    foreach ($line in (Get-LogTail -Path $SummaryLog -Count 4)) {
        Write-PanelLine ("  {0}" -f $line) DarkGray
    }

    Write-PanelLine ""
    Write-PanelLine "Presiona Q para cerrar Cloudflare/n8n iniciados por este Control Center. Ctrl+C tambien intenta cierre controlado." Yellow
}

function Clear-ConsoleKeyboardBuffer {
    try {
        while ([Console]::KeyAvailable) {
            [void][Console]::ReadKey($true)
        }
    } catch {}
}

function Get-ChildProcessIds {
    param([Parameter(Mandatory = $true)][int]$ParentProcessId)

    $children = @(Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object { $_.ParentProcessId -eq $ParentProcessId })
    foreach ($child in $children) {
        $child.ProcessId
        Get-ChildProcessIds -ParentProcessId $child.ProcessId
    }
}

function Stop-ControlledProcessTree {
    param(
        [System.Diagnostics.Process]$Process,
        [Parameter(Mandatory = $true)][string]$Name
    )

    if (-not $Process) {
        return
    }

    try {
        if ($Process.HasExited) {
            Write-Summary "$Name ya estaba cerrado." "INFO"
            return
        }

        Write-Summary "Cerrando $Name iniciado por este Control Center..." "WARN"
        $ids = @(Get-ChildProcessIds -ParentProcessId $Process.Id) + @($Process.Id)
        foreach ($id in ($ids | Sort-Object -Descending -Unique)) {
            try {
                Stop-Process -Id $id -Force -ErrorAction Stop
                Write-Summary "${Name}: proceso $id cerrado." "INFO"
            } catch {
                Write-Summary "${Name}: no se pudo cerrar PID $id ($($_.Exception.Message))." "WARN"
            }
        }
    } catch {
        Write-Summary "${Name}: error durante cierre controlado ($($_.Exception.Message))." "WARN"
    }
}

function Stop-ControlCenter {
    $script:ShutdownRequested = $true
    Write-Summary "Cierre controlado solicitado." "WARN"
    Stop-ControlledProcessTree -Process $script:N8nProcess -Name "n8n/node"
    Stop-ControlledProcessTree -Process $script:GatewayProcess -Name "Aester Secure Gateway"
    Stop-ControlledProcessTree -Process $script:CloudflareProcess -Name "Cloudflare"

    foreach ($subscription in $script:EventSubscriptions) {
        try {
            Unregister-Event -SubscriptionId $subscription.Id -ErrorAction SilentlyContinue
            Remove-Job -Id $subscription.Id -Force -ErrorAction SilentlyContinue
        } catch {}
    }

    Write-Summary "Control Center finalizado." "INFO"
}

function Start-ControlCenter {
    Initialize-ControlCenterFolders
    Reset-ControlCenterLogs
    Write-Summary "Inicio seguro: n8n/backend en loopback, Cloudflare termina en Aester Secure Gateway." "INFO"
    Show-ControlPanel -Phase "Preflight"

    $cloudflaredPath = Get-CommandPathStrict -CommandName "cloudflared.exe" -MissingMessage "cloudflared no esta instalado o no esta en PATH."
    $npxPath = Get-CommandPathStrict -CommandName "npx.cmd" -MissingMessage "npx/node no esta instalado o no esta en PATH."
    $nodePath = Get-CommandPathStrict -CommandName "node.exe" -MissingMessage "node no esta instalado o no esta en PATH."

    Assert-CommandWorks -FilePath $cloudflaredPath -Arguments @("--version") -ErrorMessage "cloudflared no esta funcionando correctamente."
    Assert-CommandWorks -FilePath $npxPath -Arguments @("--version") -ErrorMessage "npx/node no esta funcionando correctamente."
    Assert-CommandWorks -FilePath $npxPath -Arguments @("-y", "n8n", "start", "--help") -ErrorMessage "n8n no esta disponible via npx -y."
    $scopeEnforcer = Join-Path $AesterRoot "scripts\enforce_n8n_google_scopes.js"
    & $nodePath $scopeEnforcer --apply | Add-Content -LiteralPath $N8nLog -Encoding UTF8
    if ($LASTEXITCODE -ne 0) {
        throw "No se pudieron verificar los alcances minimos de Google en n8n."
    }
    Test-N8nPortFree
    Test-GatewayPortFree

    Write-Summary "Preflight OK. cloudflared, node y n8n disponibles; puertos 5678/8787 libres." "OK"

    $n8nEnv = @{
        WEBHOOK_URL = "http://127.0.0.1:5678/"
        N8N_LISTEN_ADDRESS = "127.0.0.1"
        N8N_HOST = "127.0.0.1"
        N8N_PORT = "5678"
        N8N_PROTOCOL = "http"
        N8N_EDITOR_BASE_URL = "http://127.0.0.1:5678"
        EXECUTIONS_DATA_PRUNE = "true"
        EXECUTIONS_DATA_MAX_AGE = "168"
        EXECUTIONS_DATA_PRUNE_MAX_COUNT = "1000"
        EXECUTIONS_DATA_PRUNE_SOFT_DELETE_INTERVAL = "5"
        EXECUTIONS_DATA_PRUNE_HARD_DELETE_INTERVAL = "15"
        EXECUTIONS_DATA_SAVE_ON_SUCCESS = "none"
        EXECUTIONS_DATA_SAVE_ON_ERROR = "all"
        EXECUTIONS_DATA_SAVE_ON_PROGRESS = "false"
        EXECUTIONS_DATA_SAVE_MANUAL_EXECUTIONS = "false"
        N8N_ENFORCE_SETTINGS_FILE_PERMISSIONS = "true"
        NODE_OPTIONS = "--use-system-ca --dns-result-order=ipv4first"
    }
    Add-Content -LiteralPath $N8nLog -Value "WEBHOOK_URL=http://127.0.0.1:5678/" -Encoding UTF8
    Add-Content -LiteralPath $N8nLog -Value "RETENTION=7d/1000; PRUNE=5m/15m; SAVE_SUCCESS=none" -Encoding UTF8
    Add-Content -LiteralPath $N8nLog -Value "NODE_OPTIONS=--use-system-ca --dns-result-order=ipv4first" -Encoding UTF8

    $script:N8nProcess = Start-LoggedProcess -Name "n8n" -FilePath $npxPath -Arguments @("-y", "n8n", "start") -LogPath $N8nLog -Environment $n8nEnv
    Wait-N8nReady -TimeoutSeconds 120 | Out-Null
    Write-Summary "n8n responde en $N8nLocalUrl." "OK"

    $script:GatewayProcess = Start-LoggedProcess -Name "secure-gateway" -FilePath $nodePath -Arguments @("--env-file=.env", "server/secure-gateway.js") -LogPath $GatewayLog
    Wait-GatewayReady -TimeoutSeconds 45 | Out-Null
    Write-Summary "Aester Secure Gateway responde en $GatewayLocalUrl." "OK"

    $script:CloudflareProcess = Start-LoggedProcess -Name "cloudflare" -FilePath $cloudflaredPath -Arguments @("tunnel", "--url", $TunnelTarget) -LogPath $CloudflareLog
    $script:CloudflareUrl = Wait-CloudflareUrl -TimeoutSeconds 75
    Set-Content -LiteralPath $CloudflareUrlFile -Value $script:CloudflareUrl -Encoding UTF8
    Write-Summary "URL Cloudflare detectada y guardada; destino exclusivo: Secure Gateway." "OK"
    Test-PublicGatewaySurface -PublicUrl $script:CloudflareUrl
    Set-TelegramSecureWebhook -NodePath $nodePath -PublicUrl $script:CloudflareUrl

    $workflowDeadline = (Get-Date).AddSeconds(25)
    while ((Get-Date) -lt $workflowDeadline) {
        Update-WorkflowStatusFromLog
        if (($RequiredWorkflows | Where-Object { $script:WorkflowStatus[$_] -ne "activo" }).Count -eq 0) {
            break
        }
        Show-ControlPanel -Phase "Verificando workflows activos..."
        Start-Sleep -Seconds 2
    }

    foreach ($workflow in $RequiredWorkflows) {
        if ($script:WorkflowStatus[$workflow] -eq "activo") {
            Write-Summary "Workflow activo confirmado por log: $workflow" "OK"
        } else {
            Write-Summary "Workflow pendiente de confirmar por log: $workflow. Revisar editor n8n." "WARN"
        }
    }

    Open-N8nEditor
    Start-AesterDesktop
    Show-ControlPanel -Phase "Listo. Prueba Telegram ahora."
    Clear-ConsoleKeyboardBuffer

    while (-not $script:ShutdownRequested) {
        Update-WorkflowStatusFromLog
        Show-ControlPanel -Phase "Monitoreando. Telegram listo para prueba."

        for ($i = 0; $i -lt 15; $i++) {
            try {
                if ([Console]::KeyAvailable) {
                    $key = [Console]::ReadKey($true)
                    if ($key.Key -eq [ConsoleKey]::Q) {
                        Stop-ControlCenter
                        return
                    }
                }
            } catch {}
            Start-Sleep -Milliseconds 200
        }
    }
}

try {
    Start-ControlCenter
} catch {
    Write-Summary $_.Exception.Message "ERROR"
    Show-ControlPanel -Phase "ERROR: $($_.Exception.Message)"
    Write-PanelLine ""
    Write-PanelLine "No se completo el inicio. Revisa logs en D:\Aester\Aester_Activo\logs\startup." Red
    Write-PanelLine "Presiona cualquier tecla para cerrar esta ventana." Yellow
    try { [void][Console]::ReadKey($true) } catch {}
    Stop-ControlCenter
    exit 1
} finally {
    if (-not $script:ShutdownRequested) {
        Write-Summary "La consola termino sin solicitud explicita de cierre. Intentando cierre controlado de procesos propios." "WARN"
        Stop-ControlCenter
    }
}
