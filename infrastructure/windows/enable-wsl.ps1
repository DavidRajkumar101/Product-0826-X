# Enables the Windows features Docker Desktop needs (WSL2 backend).
# Self-elevates. A Windows restart is required afterward; this does not force one.

$ErrorActionPreference = "Continue"
$log = Join-Path $PSScriptRoot "enable-wsl.log"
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

Log "Enabling Microsoft-Windows-Subsystem-Linux..."
& dism.exe /online /enable-feature /featurename:Microsoft-Windows-Subsystem-Linux /all /norestart 2>&1 | ForEach-Object { Log "dism: $_" }
Log "Enabling VirtualMachinePlatform..."
& dism.exe /online /enable-feature /featurename:VirtualMachinePlatform /all /norestart 2>&1 | ForEach-Object { Log "dism: $_" }

Log "Done. Restart Windows, then start Docker Desktop and run: docker version"
