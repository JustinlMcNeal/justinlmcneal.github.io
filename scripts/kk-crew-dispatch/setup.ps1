# Register a Grok Bot webhook peer for KK Crew dispatch.
# Usage: .\setup.ps1 -Name smojo -Url 'https://…' [-Default]
# Sender key: prompted securely, or env GROKBOT_KEY for one-shot (not logged).

param(
  [Parameter(Mandatory = $true)][string]$Name,
  [Parameter(Mandatory = $true)][string]$Url,
  [switch]$Default,
  [switch]$List,
  [string]$Remove
)

$ErrorActionPreference = "Stop"
$configDir = Join-Path $env:USERPROFILE ".config\kk-crew-dispatch"
$configPath = Join-Path $configDir "bots.json"

if ($List) {
  if (-not (Test-Path $configPath)) { Write-Host "No bots configured."; exit 0 }
  $cfg = Get-Content $configPath -Raw | ConvertFrom-Json
  $cfg.bots | ForEach-Object {
    $mark = if ($cfg.default -eq $_.name) { "*" } else { " " }
    Write-Host "$mark $($_.name)  $($_.url.Substring(0, [Math]::Min(48, $_.url.Length)))…"
  }
  exit 0
}

if ($Remove) {
  if (-not (Test-Path $configPath)) { Write-Error "No config"; exit 1 }
  $cfg = Get-Content $configPath -Raw | ConvertFrom-Json
  $cfg.bots = @($cfg.bots | Where-Object { $_.name -ne $Remove })
  if ($cfg.default -eq $Remove) { $cfg.default = ($cfg.bots | Select-Object -First 1).name }
  [System.IO.File]::WriteAllText($configPath, ($cfg | ConvertTo-Json -Depth 6), (New-Object System.Text.UTF8Encoding($false)))
  Write-Host "Removed $Remove"
  exit 0
}

New-Item -ItemType Directory -Force -Path $configDir | Out-Null

# Windows consoles often break paste into Read-Host -AsSecureString (only 1 char).
# Prefer: copy key to clipboard, then run setup (or set env GROKBOT_KEY for one shot).
$key = $env:GROKBOT_KEY
if ([string]::IsNullOrWhiteSpace($key)) {
  Write-Host @"
Sender key for '$Name':
  1) Copy the FULL key from Grok Bot (Ctrl+C) — leave it on the clipboard
  2) Press Enter here (we read the clipboard; SecureString paste is broken on Windows)
  Or set env GROKBOT_KEY for one shot instead.
"@
  [void](Read-Host "Press Enter when the key is on the clipboard")
  try { $key = Get-Clipboard -Raw } catch { $key = [Windows.Forms.Clipboard]::GetText() }
}
if ([string]::IsNullOrWhiteSpace($key)) { Write-Error "Empty key / empty clipboard"; exit 1 }
$key = $key.Trim()
if ($key.Length -lt 8) {
  Write-Error "Key looks too short ($($key.Length) chars). Copy the full key, then run setup again."
  exit 1
}
Write-Host "Clipboard/key length OK ($($key.Length) chars)."

$cfg = @{ default = $null; bots = @() }
if (Test-Path $configPath) {
  $cfg = Get-Content $configPath -Raw | ConvertFrom-Json
  if (-not $cfg.bots) { $cfg | Add-Member -NotePropertyName bots -NotePropertyValue @() -Force }
  $cfg.bots = @($cfg.bots | Where-Object { $_.name -ne $Name })
}

$bot = [pscustomobject]@{ name = $Name; url = $Url; key = $key }
$cfg.bots = @($cfg.bots) + @($bot)
if ($Default -or -not $cfg.default) { $cfg.default = $Name }

[System.IO.File]::WriteAllText($configPath, ($cfg | ConvertTo-Json -Depth 6), (New-Object System.Text.UTF8Encoding($false)))
# Best-effort lockdown (ignore failures — config still usable)
try {
  $grant = '{0}:(R,W)' -f $env:USERNAME
  & icacls.exe $configPath /inheritance:r /grant:r $grant | Out-Null
} catch { }

Write-Host "Saved $Name → $configPath (default=$($cfg.default), key_len=$($key.Trim().Length))"
Write-Host "Next: .\send.ps1 -Task ping"
