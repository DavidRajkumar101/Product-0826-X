# Hosts the nego web app in IIS.
#
# Serves apps/web/dist from an IIS site on port 8080. The app talks to the
# Node API directly at http://<same-host>:3000 (CORS enabled), so no reverse
# proxy / ARR is needed.
#
# Self-elevates if not already admin. Progress is written to
# infrastructure/iis/deploy.log so a caller without a console can read it.

$ErrorActionPreference = "Continue"
$log = Join-Path $PSScriptRoot "deploy.log"

function Log($msg) {
    $line = "[{0}] {1}" -f (Get-Date -Format "HH:mm:ss"), $msg
    Add-Content -Path $log -Value $line
    Write-Host $line
}

Set-Content -Path $log -Value ""

# --- self-elevate ---------------------------------------------------------
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = New-Object Security.Principal.WindowsPrincipal($identity)
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    Log "Not elevated - requesting elevation..."
    $p = Start-Process powershell -Verb RunAs -Wait -PassThru -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`""
    Log "Elevated process exited with code $($p.ExitCode)"
    exit $p.ExitCode
}

Log "Running elevated."

$siteName    = "nego"
$port        = 8080
$physicalPath = (Resolve-Path (Join-Path $PSScriptRoot "..\..\apps\web\dist")).Path
$repoRoot     = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$appcmd      = Join-Path $env:SystemRoot "System32\inetsrv\appcmd.exe"

Log "Physical path: $physicalPath"

# The worker process runs as the app pool identity, which cannot read a user
# profile directory by default. Grant IIS_IUSRS read access to the repo so the
# static files (and future rebuilds) are readable.
Log "Granting IIS_IUSRS read access to $repoRoot"
& icacls $repoRoot /grant "IIS_IUSRS:(OI)(CI)RX" /T /Q 2>&1 | ForEach-Object { Log "icacls: $_" }
& icacls $repoRoot /grant "IUSR:(OI)(CI)RX" /T /Q 2>&1 | ForEach-Object { Log "icacls: $_" }

# --- app pool (static content, no managed runtime) ------------------------
& $appcmd list apppool /name:$siteName *> $null
if ($LASTEXITCODE -ne 0) {
    & $appcmd add apppool /name:$siteName /managedRuntimeVersion:"" /managedPipelineMode:"Integrated" | ForEach-Object { Log "appcmd: $_" }
    Log "Created app pool $siteName"
} else {
    Log "App pool $siteName already exists"
}

# --- site -----------------------------------------------------------------
& $appcmd list site /name:$siteName *> $null
if ($LASTEXITCODE -ne 0) {
    & $appcmd add site /name:$siteName /physicalPath:$physicalPath "/bindings:http/*:${port}:" | ForEach-Object { Log "appcmd: $_" }
    Log "Created site $siteName on port $port"
} else {
    & $appcmd set site /site.name:$siteName "/[path=''].physicalPath:$physicalPath" | ForEach-Object { Log "appcmd: $_" }
    Log "Updated site $siteName physical path"
}

# The root application's app pool is set separately (add site has no such flag).
& $appcmd set app "$siteName/" /applicationPool:$siteName | ForEach-Object { Log "appcmd: $_" }
Log "Assigned app pool $siteName to the site's root application"

& $appcmd start site /site.name:$siteName | ForEach-Object { Log "appcmd: $_" }

Log "Done. nego hosted at http://localhost:$port (API expected at http://localhost:3000)"
