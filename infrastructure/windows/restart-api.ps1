# Restarts the nego-api scheduled task so the improved wrapper takes effect now.
# Self-elevates.

$ErrorActionPreference = "Continue"
$log = Join-Path $PSScriptRoot "restart-api.log"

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

& schtasks.exe /end /tn "nego-api" 2>&1 | ForEach-Object { Log "schtasks: $_" }
Start-Sleep -Seconds 2
& schtasks.exe /run /tn "nego-api" 2>&1 | ForEach-Object { Log "schtasks: $_" }

Log "Done. nego-api task restarted with the updated wrapper."
