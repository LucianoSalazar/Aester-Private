$env:PORT="9998"
$process = Start-Process node -ArgumentList "server/index.js" -PassThru -RedirectStandardOutput "backend_test.log" -RedirectStandardError "backend_test.err.log"

Write-Output "Waiting 15 seconds for backend to start..."
Start-Sleep -Seconds 15

function Test-Chat {
    param([string]$message)
    Write-Output "Testing: $message"
    try {
        $body = @{ message = $message } | ConvertTo-Json
        $response = Invoke-RestMethod -Uri "http://127.0.0.1:9998/api/chat" -Method Post -Body $body -ContentType "application/json" -TimeoutSec 300
        Write-Output "Response Model: $($response.model)"
        Write-Output "Response Text: $($response.response)"
    } catch {
        Write-Output "Error querying API: $_"
    }
}

Test-Chat -message "abre Chrome"
Start-Sleep -Seconds 2

Test-Chat -message "Necesito ayuda"
Start-Sleep -Seconds 2

Test-Chat -message "Explícame cómo funciona Aester"

Write-Output "Stopping backend..."
Stop-Process -Id $process.Id -Force

Write-Output ""
Write-Output "==== BACKEND LOGS ===="
Get-Content "backend_test.log" | Select-String "Aester Brain Router"
