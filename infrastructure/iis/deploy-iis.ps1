# Hosts the nego web app in IIS.
#
# Serves the built static app (apps/web/dist) from an IIS site on port 8080.
# The app talks to the Node API directly at http://<same-host>:3000 (CORS is
# enabled), so no reverse proxy / ARR is needed for the demo.
#
# Run from an elevated prompt:
#   powershell -ExecutionPolicy Bypass -File infrastructure\iis\deploy-iis.ps1
#
# The script self-elevates if it is not already running as administrator.

$ErrorActionPreference = "Stop"

# --- self-elevate ---------------------------------------------------------
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = New-Object Security.Principal.WindowsPrincipal($identity)
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    Write-Host "Requesting elevation..."
    Start-Process powershell -Verb RunAs -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`""
    exit
}

$siteName    = "nego"
$port        = 8080
$physicalPath = (Resolve-Path (Join-Path $PSScriptRoot "..\..\apps\web\dist")).Path
$appcmd      = Join-Path $env:SystemRoot "System32\inetsrv\appcmd.exe"

Write-Host "Physical path: $physicalPath"

# --- app pool (static content, no managed runtime) ------------------------
& $appcmd list apppool /name:$siteName 2>$null | Out-Null
if ($LASTEXITCODE -ne 0) {
    & $appcmd add apppool /name:$siteName /managedRuntimeVersion:"" /managedPipelineMode:"Integrated"
    Write-Host "Created app pool $siteName"
} else {
    Write-Host "App pool $siteName already exists"
}

# --- site -----------------------------------------------------------------
& $appcmd list site /name:$siteName 2>$null | Out-Null
if ($LASTEXITCODE -ne 0) {
    & $appcmd add site /name:$siteName /id:* /physicalPath:$physicalPath "/bindings:http/*:${port}:" /applicationPool:$siteName
    Write-Host "Created site $siteName on port $port"
} else {
    & $appcmd set site /site.name:$siteName "/[path=''].physicalPath:$physicalPath"
    Write-Host "Updated site $siteName physical path"
}

& $appcmd start site /site.name:$siteName

Write-Host ""
Write-Host "nego is hosted at http://localhost:$port"
Write-Host "It expects the API at http://localhost:3000 (start it with: npm run dev:api)"
