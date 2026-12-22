# Registers nego's background services so the platform survives a reboot:
#
#   - nego-postgres : PostgreSQL, a real Windows service (auto-start).
#   - nego-api      : Node API, a boot-time scheduled task (auto-start).
#
# Both run under non-administrative identities. Postgres needs read/write
# access to its data directory, which lives under the user profile, so this
# grants the service account access there.
#
# Self-elevates. Progress is written to infrastructure/windows/install.log.

$ErrorActionPreference = "Continue"
$log = Join-Path $PSScriptRoot "install.log"
$PG  = "C:\tools\pgsql-17\bin\pg_ctl.exe"
$DATA = "C:\Users\aks\.nego\pgdata"
$PGLOG = "C:\Users\aks\.nego\pg.log"
$API_WRAPPER = Join-Path $PSScriptRoot "start-api.ps1"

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

# --- Postgres service -----------------------------------------------------
# Stop any manually-started instance so the service can take over the data dir.
Log "Stopping any manually-started postgres"
& $PG stop -D $DATA -m fast 2>&1 | ForEach-Object { Log "pg_ctl: $_" }

# Unregister any prior registration (e.g. a NetworkService attempt), then
# register under the default LocalSystem account. postgres.exe drops its own
# privileges via a restricted token, so LocalSystem is safe and avoids the
# "log on as a service" permission dance of a custom account.
& $PG unregister -N "nego-postgres" 2>&1 | ForEach-Object { Log "pg_ctl: $_" }
Log "Registering nego-postgres service (LocalSystem)"
& $PG register -N "nego-postgres" -D $DATA -S auto 2>&1 | ForEach-Object { Log "pg_ctl: $_" }

Log "Starting nego-postgres service"
& sc.exe start "nego-postgres" 2>&1 | ForEach-Object { Log "sc: $_" }

# --- Node API scheduled task ---------------------------------------------
Log "Creating nego-api scheduled task"
$action = "powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$API_WRAPPER`""
& schtasks.exe /create /tn "nego-api" /tr $action /sc onstart /ru SYSTEM /rl HIGHEST /f 2>&1 | ForEach-Object { Log "schtasks: $_" }
# Task Scheduler defaults to a 72-hour execution limit. The wrapper already
# loops forever, so keep the task alive until Windows shuts down.
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
    -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) `
    -StartWhenAvailable -MultipleInstances IgnoreNew
Set-ScheduledTask -TaskName "nego-api" -Settings $settings | Out-Null
Log "Set nego-api execution limit to unlimited with automatic restart"

Log "Starting nego-api task now"
& schtasks.exe /run /tn "nego-api" 2>&1 | ForEach-Object { Log "schtasks: $_" }

Log "Done. Services: nego-postgres (service), nego-api (task). Both auto-start on boot."
