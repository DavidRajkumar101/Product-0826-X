# Runs the nego API as a boot-time process (invoked by the nego-api scheduled
# task). Waits for Postgres, sets the runtime environment, then runs the
# compiled NestJS app. If the process exits (e.g. Postgres was briefly down),
# it is restarted after a short pause.

$ErrorActionPreference = "Continue"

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

# Defaults for local development. Real values can be set in the process
# environment or in the repo-root .env file (which is gitignored).
if (-not $env:DATABASE_URL) {
    $env:DATABASE_URL = "postgresql://nego:nego@localhost:5433/nego"
}
if (-not $env:OTP_DEV_MODE) {
    $env:OTP_DEV_MODE = "true"
}
# Local development accepts explicitly declared fake KYC documents only.
# Real documents require separate production configuration in .env.
if (-not $env:KYC_TEST_MODE) {
    $env:KYC_TEST_MODE = "true"
}

$envFile = "C:\Users\aks\nego\.env"
if (Test-Path $envFile) {
    Get-Content $envFile | ForEach-Object {
        if ($_ -match '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$') {
            $name = $matches[1]
            $value = $matches[2].Trim().Trim('"').Trim("'")
            [Environment]::SetEnvironmentVariable($name, $value, "Process")
        }
    }
}

$log = if ($env:API_LOG_PATH) { $env:API_LOG_PATH } else { "C:\Users\aks\.nego\api.log" }
Set-Location "C:\Users\aks\nego\services\api"

# Run forever, restarting on unexpected exit (covers a DB-down-at-boot crash).
while ($true) {
    Add-Content -Path $log -Value "[$(Get-Date -Format o)] starting nego API"
    node dist\main.js *>> $log
    $code = $LASTEXITCODE
    Add-Content -Path $log -Value "[$(Get-Date -Format o)] nego API exited with code $code; restarting in 5s"
    Start-Sleep -Seconds 5
}
