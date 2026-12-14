# Heartbeat sender: queues an "auto-continue" prompt into the target Nego session.
# Uses the OpenCode v2 HTTP API directly (Basic auth opencode:<password> from service.json)
# so it returns as soon as the message is queued instead of blocking for the whole turn.
$ErrorActionPreference = 'Stop'
$svc   = Get-Content "$env:USERPROFILE\.config\opencode\service.json" | ConvertFrom-Json
$pw    = $svc.password
$port  = 28894
foreach ($p in 28894..28900) {
  $code = curl.exe -s -m 5 -u "opencode:$pw" -o $null -w '%{http_code}' "http://127.0.0.1:$p/api/info"
  if ($code -eq '200') { $port = $p; break }
}
$session  = 'ses_da90c4799ffeWVS8yZeG6CxaDW'
# Payload lives in the approved temp dir (next-to-script copy is a fallback).
$payload  = Join-Path $env:TEMP 'opencode\nego-heartbeat-payload.json'
if (-not (Test-Path $payload)) { $payload = "$PSScriptRoot\nego-heartbeat-payload.json" }
if (-not (Test-Path $payload)) { throw "heartbeat payload file not found" }
$respFile = Join-Path $env:TEMP "opencode\hb-last-resp.json"
$code = curl.exe -s -m 20 -u "opencode:$pw" -H 'Content-Type: application/json' `
        --data-binary "@$payload" -o $respFile -w '%{http_code}' `
        "http://127.0.0.1:$port/api/session/$session/prompt"
if ($code -ne '200') { throw "heartbeat POST failed: HTTP $code (see $respFile)" }
"{0:o} heartbeat POST -> HTTP {1}" -f (Get-Date), $code
