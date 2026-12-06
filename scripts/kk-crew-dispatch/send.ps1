# POST a task to Smojo (or named bot). 200 = accepted, not done.
param(
  [Parameter(Mandatory = $true)][string]$Task,
  [string]$Bot,
  [string]$Context,
  [string]$ContextFile,
  [switch]$DryRun
)

$ErrorActionPreference = "Stop"
$configPath = Join-Path $env:USERPROFILE ".config\kk-crew-dispatch\bots.json"
if (-not (Test-Path $configPath)) {
  Write-Error "Not configured. Run setup.ps1 first (see docs/plans/brain/01b-dispatch-bridge/SETUP.md)."
  exit 2
}

$cfg = Get-Content $configPath -Raw | ConvertFrom-Json
$name = if ($Bot) { $Bot } else { $cfg.default }
$peer = $cfg.bots | Where-Object { $_.name -eq $name } | Select-Object -First 1
if (-not $peer) { Write-Error "Bot '$name' not found"; exit 1 }

$ctx = $Context
if ($ContextFile) {
  if ($ContextFile -eq "-") { $ctx = [Console]::In.ReadToEnd() }
  else { $ctx = Get-Content $ContextFile -Raw }
}

$bodyObj = [ordered]@{
  request_id = [guid]::NewGuid().ToString()
  task       = $Task
  target     = $name
  sender     = @{
    agent    = if ($env:GROKBOT_SENDER_AGENT) { $env:GROKBOT_SENDER_AGENT } else { "cursor-auto" }
    cwd      = (Get-Location).Path
    user     = $env:USERNAME
    hostname = $env:COMPUTERNAME
    sent_at  = (Get-Date).ToUniversalTime().ToString("o")
  }
  context    = $ctx
}

$json = $bodyObj | ConvertTo-Json -Depth 8 -Compress
if ($DryRun) {
  Write-Host "DRY RUN → $($peer.url)"
  Write-Host $json
  exit 0
}

$headers = @{
  "Content-Type"     = "application/json"
  "Authorization"    = "Bearer $($peer.key)"
  "X-Automation-Key" = $peer.key
}

try {
  $resp = Invoke-WebRequest -Uri $peer.url -Method POST -Body $json -Headers $headers -TimeoutSec 20 -UseBasicParsing
  Write-Host "sent status=$($resp.StatusCode) request_id=$($bodyObj.request_id) bot=$name"
  Write-Host "(accepted ≠ done — check Smojo chat)"
  exit 0
} catch {
  Write-Error "send failed: $_"
  exit 1
}
