# Installs Microsoft Application Request Routing (ARR) and enables IIS proxying.
# Self-elevates. Logs to install-arr.log.

$ErrorActionPreference = "Continue"
$log = Join-Path $PSScriptRoot "install-arr.log"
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

Log "Installing Microsoft Application Request Routing..."
& winget.exe install --id Microsoft.IIS.ApplicationRequestRouting --exact --silent --accept-source-agreements --accept-package-agreements 2>&1 | ForEach-Object { Log "winget: $_" }

$appcmd = Join-Path $env:SystemRoot "System32\inetsrv\appcmd.exe"
Log "Enabling IIS proxy..."
& $appcmd set config -section:system.webServer/proxy /enabled:"True" 2>&1 | ForEach-Object { Log "appcmd: $_" }

Log "Done. ARR installed and proxy enabled."
