# nego Postgres backup. Dumps the nego database with pg_dump (custom format),
# keeps the newest $Keep backups, and prunes older ones.
#
# Usage:  powershell -NoProfile -ExecutionPolicy Bypass -File infrastructure\windows\backup-db.ps1
# Env:    DATABASE_URL (default postgresql://nego:nego@localhost:5433/nego)
#         BACKUP_DIR   (default C:\Users\aks\.nego\backups)
#         KEEP         (default 14)

$ErrorActionPreference = "Stop"

$dbUrl = if ($env:DATABASE_URL) { $env:DATABASE_URL } else { "postgresql://nego:nego@localhost:5433/nego" }
$backupDir = if ($env:BACKUP_DIR) { $env:BACKUP_DIR } else { "C:\Users\aks\.nego\backups" }
$keep = if ($env:KEEP) { [int]$env:KEEP } else { 14 }

# Locate pg_dump: PATH first, then the known local Postgres 17 install.
$pgDump = Get-Command pg_dump -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source
if (-not $pgDump) {
    $candidates = @("C:\tools\pgsql-17\bin\pg_dump.exe") + (Get-ChildItem 'C:\Program Files\PostgreSQL' -ErrorAction SilentlyContinue | ForEach-Object { Join-Path $_.FullName 'bin\pg_dump.exe' })
    $pgDump = $candidates | Where-Object { Test-Path $_ } | Select-Object -First 1
}
if (-not $pgDump) {
    # Fall back to the directory of the running postgres.exe.
    $pgProc = Get-Process -Name postgres -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty Path
    if ($pgProc) { $pgDump = Join-Path (Split-Path $pgProc) 'pg_dump.exe' }
}
if (-not $pgDump -or -not (Test-Path $pgDump)) {
    Write-Error "pg_dump not found (looked in PATH, C:\tools\pgsql-*, Program Files\PostgreSQL, running process dir)"
    exit 1
}

New-Item -ItemType Directory -Force -Path $backupDir | Out-Null
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$out = Join-Path $backupDir "nego-$stamp.dump"

# pg_dump reads the standard PG* env vars; derive them from DATABASE_URL.
$uri = [Uri]$dbUrl
$env:PGHOST = $uri.Host
$env:PGPORT = if ($uri.Port -gt 0) { $uri.Port } else { "5432" }
$env:PGDATABASE = $uri.AbsolutePath.TrimStart('/')
$cred = $uri.UserInfo -split ':'
$env:PGUSER = $cred[0]
if ($cred.Length -gt 1) { $env:PGPASSWORD = $cred[1] }

& $pgDump -Fc -d $env:PGDATABASE -h $env:PGHOST -p $env:PGPORT -U $env:PGUSER -f $out
if ($LASTEXITCODE -ne 0) { Write-Error "pg_dump failed with code $LASTEXITCODE"; exit $LASTEXITCODE }

$size = (Get-Item $out).Length
Write-Host "backup written: $out ($size bytes)"

# Retention: keep the newest $keep dumps.
Get-ChildItem $backupDir -Filter 'nego-*.dump' | Sort-Object Name -Descending | Select-Object -Skip $keep | ForEach-Object {
    Remove-Item $_.FullName -Force
    Write-Host "pruned old backup: $($_.Name)"
}
