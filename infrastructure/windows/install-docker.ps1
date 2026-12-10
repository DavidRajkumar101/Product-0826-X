# Installs Docker Desktop for the upcoming Cloudflare container deployment.
# Self-elevates. Does not force a reboot; WSL2 may require one afterward.

$ErrorActionPreference = "Continue"
$log = Join-Path $PSScriptRoot "docker-install.log"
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

if (Test-Path "C:\Program Files\Docker\Docker\Docker Desktop.exe") {
    Log "Docker Desktop is already installed"
} else {
    Log "Installing WSL2 (no distribution) if needed..."
    & wsl.exe --install --no-distribution 2>&1 | ForEach-Object { Log "wsl: $_" }

    Log "Installing Docker Desktop via winget..."
    & winget.exe install --id Docker.DockerDesktop --exact --silent --accept-source-agreements --accept-package-agreements 2>&1 | ForEach-Object { Log "winget: $_" }
}

if (Test-Path "C:\Program Files\Docker\Docker\Docker Desktop.exe") {
    Log "Starting Docker Desktop..."
    Start-Process "C:\Program Files\Docker\Docker\Docker Desktop.exe"
} else {
    Log "Docker Desktop executable was not found after install"
}

Start-Sleep -Seconds 20
Log "Checking docker version..."
& docker.exe version 2>&1 | ForEach-Object { Log "docker: $_" }
Log "Done. If WSL2/Docker asks for a restart, reboot Windows, then start Docker Desktop."
