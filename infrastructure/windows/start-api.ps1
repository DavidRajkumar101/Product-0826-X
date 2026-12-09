# Runs the nego API as a boot-time process (invoked by the nego-api scheduled
# task). Waits for Postgres, sets the runtime environment, then runs the
# compiled NestJS app. If the process exits (e.g. Postgres was briefly down),
# it is restarted after a short pause.

$ErrorActionPreference = "Continue"
$log = "C:\Users\aks\.nego\api.log"

function Test-Port([string]$Server, [int]$Port) {
    $client = New-Object Net.Sockets.TcpClient
    try {
        $iar = $client.BeginConnect($Server, $Port, $null, $null)
        $ok = $iar.AsyncWaitHandle.WaitOne(1000, $false)
        return ($ok -and $client.Connected)
    } catch {
        return $false
    } finally {
        $client.Close()
    }
}

# Wait up to ~60s for Postgres (the service and this task start in any order).
$ready = $false
for ($i = 0; $i -lt 30; $i++) {
    if (Test-Port "127.0.0.1" 5433) { $ready = $true; break }
    Start-Sleep -Seconds 2
}
if (-not $ready) {
    Add-Content -Path $log -Value "[$(Get-Date -Format o)] WARN: postgres not reachable after 60s, starting anyway"
}

$env:DATABASE_URL = "postgresql://nego:nego@localhost:5433/nego"
$env:OTP_DEV_MODE = "true"
Set-Location "C:\Users\aks\nego\services\api"

# Run forever, restarting on unexpected exit (covers a DB-down-at-boot crash).
while ($true) {
    Add-Content -Path $log -Value "[$(Get-Date -Format o)] starting nego API"
    node dist\main.js *>> $log
    $code = $LASTEXITCODE
    Add-Content -Path $log -Value "[$(Get-Date -Format o)] nego API exited with code $code; restarting in 5s"
    Start-Sleep -Seconds 5
}
