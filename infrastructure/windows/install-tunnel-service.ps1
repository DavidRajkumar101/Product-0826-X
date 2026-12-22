# Registers the Cloudflare quick tunnel to IIS (:8080) as a boot-time task.
# This keeps the laptop-hosted backend publicly reachable after restarts.
# Self-elevates. Logs to install-tunnel-service.log.

$ErrorActionPreference = "Continue"
$log = Join-Path $PSScriptRoot "install-tunnel-service.log"
function Log($msg) {
    $line = "[{0}] {1}" -f (Get-Date -Format "HH:mm:ss"), $msg
    Add-Content -Path $log -Value $line
    Write-Host $line
}
Set-Content -Path $log -Value ""

$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = New-Object Security.Principal.WindowsPrincipal($identity)
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    Log "Not elevated - requesting elevation..."
    $p = Start-Process powershell -Verb RunAs -Wait -PassThru -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`""
    Log "Elevated process exited with code $($p.ExitCode)"
    exit $p.ExitCode
}
Log "Running elevated."

$wrapper = Join-Path $PSScriptRoot "start-tunnel.ps1"
$action = "powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$wrapper`""
& schtasks.exe /create /tn "nego-tunnel" /tr $action /sc onstart /ru SYSTEM /rl HIGHEST /f 2>&1 | ForEach-Object { Log "schtasks: $_" }
# Do not let the default 72-hour task limit kill the tunnel. The wrapper also
# keeps cloudflared alive and publishes new quick-tunnel hostnames to the
# stable Worker gateway.
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
    -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) `
    -StartWhenAvailable -MultipleInstances IgnoreNew
Set-ScheduledTask -TaskName "nego-tunnel" -Settings $settings | Out-Null
Log "Set nego-tunnel execution limit to unlimited with automatic restart"

if (-not (Get-Process cloudflared -ErrorAction SilentlyContinue)) {
    Log "Starting nego-tunnel now..."
    & schtasks.exe /run /tn "nego-tunnel" 2>&1 | ForEach-Object { Log "schtasks: $_" }
} else {
    Log "cloudflared is already running; leaving the current tunnel active"
}

Log "Done. The IIS backend tunnel will start automatically on boot."
