# Runs the Cloudflare quick tunnel to IIS (:8080) forever, restarting it if it
# exits. Whenever cloudflared reports a new quick-tunnel hostname, this script
# publishes that origin to the stable Cloudflare Worker gateway so existing web
# and Android builds keep working without a rebuild.

$ErrorActionPreference = "Continue"

$cloudflared = "C:\tools\cloudflared\cloudflared.exe"
$tunnelLog = "C:\Users\aks\.nego\tunnel.log"
$serviceLog = "C:\Users\aks\.nego\tunnel-service.log"
$tokenFile = "C:\Users\aks\.nego\origin-sync-token.txt"
$syncUrl = "https://nego-web.nego-market.workers.dev/__nego/origin"

function Write-Log([string]$Message) {
    Add-Content -Path $serviceLog -Value "[$(Get-Date -Format o)] $Message"
}

function Sync-Origin([string]$Origin) {
    if (-not (Test-Path $tokenFile)) {
        Write-Log "origin sync token missing at $tokenFile"
        return $false
    }
    try {
        $token = (Get-Content $tokenFile -Raw).Trim()
        $body = @{ origin = $Origin } | ConvertTo-Json -Compress
        Invoke-RestMethod -Uri $syncUrl -Method Post `
            -Headers @{ Authorization = "Bearer $token" } `
            -ContentType "application/json" -Body $body -TimeoutSec 20 | Out-Null
        Write-Log "synced API origin $Origin"
        return $true
    } catch {
        Write-Log "origin sync failed: $($_.Exception.Message)"
        return $false
    }
}

while ($true) {
    # Never leave an orphan tunnel when the task is restarted manually.
    Get-Process cloudflared -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
    Start-Sleep -Milliseconds 500

    $startOffset = 0
    if (Test-Path $tunnelLog) {
        $startOffset = (Get-Item $tunnelLog).Length
    }

    Write-Log "starting cloudflared tunnel to http://localhost:8080"
    $process = Start-Process -FilePath $cloudflared `
        -ArgumentList @("tunnel", "--url", "http://localhost:8080", "--no-autoupdate", "--logfile", $tunnelLog) `
        -PassThru -WindowStyle Hidden

    $currentOrigin = $null
    $synced = $false
    while (-not $process.HasExited) {
        if (-not $currentOrigin) {
            Start-Sleep -Milliseconds 500
            if (Test-Path $tunnelLog) {
                try {
                    $stream = [System.IO.File]::Open($tunnelLog, "Open", "Read", "ReadWrite")
                    try {
                        if ($startOffset -gt $stream.Length) { $startOffset = 0 }
                        $stream.Seek($startOffset, "Begin") | Out-Null
                        $reader = New-Object System.IO.StreamReader($stream)
                        $text = $reader.ReadToEnd()
                    } finally {
                        $reader.Close()
                        $stream.Close()
                    }
                    $matches = [regex]::Matches($text, "https://[a-z0-9-]+\.trycloudflare\.com")
                    if ($matches.Count -gt 0) {
                        $currentOrigin = $matches[$matches.Count - 1].Value
                        Write-Log "tunnel origin $currentOrigin"
                    }
                } catch {
                    # cloudflared may still be writing; retry on the next tick.
                }
            }
        } else {
            Start-Sleep -Seconds 5
        }

        if ($currentOrigin -and -not $synced) {
            $synced = Sync-Origin $currentOrigin
            if (-not $synced) {
                Write-Log "origin sync did not succeed; retrying"
            }
        }
    }

    $code = $process.ExitCode
    Write-Log "cloudflared exited with code $code; restarting in 5s"
    Start-Sleep -Seconds 5
}
