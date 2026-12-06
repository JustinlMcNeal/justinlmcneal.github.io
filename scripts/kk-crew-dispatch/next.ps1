# Dispatch the next eligible phase(s) of every plan whose README has "**Auto-chain:** on".
# Each phase goes out as its own Smojo job (one phase per job). Default is a dry run; pass -Send to post.
# Eligible = Status "Not started", every Depends Done, not listed under "**Gated phases:**", not already dispatched.
# A plan with any dispatched-but-not-Done phase waits. Gated phases wait for the owner (dispatch them by hand).
param(
  [switch]$Send,
  [string]$PlansRoot
)

$ErrorActionPreference = "Stop"
$repo = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
if (-not $PlansRoot) { $PlansRoot = Join-Path $repo "docs\plans" }
$statePath = Join-Path $env:USERPROFILE ".config\kk-crew-dispatch\dispatched.json"
$state = @{}
if (Test-Path $statePath) {
  $raw = Get-Content $statePath -Raw
  if ($raw.Trim()) { (ConvertFrom-Json $raw).PSObject.Properties | ForEach-Object { $state[$_.Name] = $_.Value } }
}

function Read-Phases([string]$file) {
  $rows = @()
  foreach ($line in Get-Content $file) {
    if ($line -notmatch '^\|\s*(\d+)\s*\|') { continue }
    $c = $line.Split('|') | ForEach-Object { $_.Trim() }
    $rows += [pscustomobject]@{
      N        = [int]$c[1]
      Status   = $c[3]
      Depends  = @([regex]::Matches($c[4], '\d+') | ForEach-Object { [int]$_.Value })
      Parallel = $c[5]
    }
  }
  return $rows
}

$sent = 0
foreach ($domainDir in Get-ChildItem $PlansRoot -Directory) {
  foreach ($planDir in Get-ChildItem $domainDir.FullName -Directory | Where-Object { $_.Name -match '^\d+[a-z]?-' }) {
    $readme = Join-Path $planDir.FullName "README.md"
    $phasesFile = Join-Path $planDir.FullName "PHASES.md"
    if (-not (Test-Path $readme) -or -not (Test-Path $phasesFile)) { continue }
    $text = Get-Content $readme -Raw
    if ($text -notmatch '(?im)^\*\*Auto-chain:\*\*\s*on\b') { continue }

    $gated = @()
    if ($text -match '(?im)^\*\*Gated phases:\*\*\s*(.*)$') { $gated = @([regex]::Matches($Matches[1], '\d+') | ForEach-Object { [int]$_.Value }) }

    $slug = "$($domainDir.Name)/$($planDir.Name -replace '^\d+[a-z]?-','')"
    $key = "$($domainDir.Name)/$($planDir.Name)"
    $rows = Read-Phases $phasesFile
    $doneNums = @($rows | Where-Object { $_.Status -match '^Done' } | ForEach-Object { $_.N })

    if (($rows | Where-Object { $_.Status -notmatch '^Done' }).Count -eq 0) { Write-Host "[$slug] all phases Done."; continue }

    $inflight = @($rows | Where-Object { $_.Status -notmatch '^Done' -and $state.ContainsKey("${key}:$($_.N)") })
    if ($inflight.Count -gt 0) {
      foreach ($r in $inflight) {
        $when = [datetime]$state["${key}:$($r.N)"].sent_at
        $age = [math]::Round(((Get-Date).ToUniversalTime() - $when.ToUniversalTime()).TotalHours, 1)
        $warn = if ($age -gt 3) { "  <-- over 3h, check Smojo chat" } else { "" }
        Write-Host "[$slug] waiting on phase $($r.N) (dispatched ${age}h ago)$warn"
      }
      continue
    }

    $ready = @($rows | Where-Object {
      $_.Status -match '^Not started' -and
      (@($_.Depends | Where-Object { $doneNums -notcontains $_ }).Count -eq 0)
    })
    foreach ($g in ($ready | Where-Object { $gated -contains $_.N })) { Write-Host "[$slug] WAITING ON OWNER: phase $($g.N) is gated. Dispatch it by hand when ready." }
    $eligible = @($ready | Where-Object { $gated -notcontains $_.N } | Sort-Object N)
    if ($eligible.Count -eq 0) { Write-Host "[$slug] nothing eligible right now."; continue }

    $first = $eligible[0]
    $wave = if ($first.Parallel -eq 'solo') { @($first) } else { @($eligible | Where-Object { $_.Parallel -eq $first.Parallel } | Select-Object -First 3) }

    foreach ($p in $wave) {
      $task = "Do KK $slug phase $($p.N)"
      $ctx = "Auto-chained by next.ps1. Follow docs/plans/$key/PROMPTS.md phase $($p.N) block and PHASES.md Exit/Do not. One phase only; do not do another phase yourself. Mark the PHASES row Done only when Exit is true. Then run `powershell -NoProfile -File scripts/kk-crew-dispatch/next.ps1 -Send` from the repo root and report its output (skip and say so if weekly usage is over ~70%); that starts the next phase as a NEW job. Then stop. Do not apply migrations, deploy, schedule crons, send email, push to main, or write to marketplaces unless the PROMPTS block says so."
      if (-not $Send) { Write-Host "[$slug] DRY RUN would dispatch: $task"; continue }
      # send.ps1 prints with Write-Host, so capture every stream (*>&1), not just stdout.
      $out = & (Join-Path $PSScriptRoot "send.ps1") -Task $task -Context $ctx *>&1 | Out-String
      Write-Host $out.Trim()
      if ($out -match 'status=200 request_id=(\S+)') {
        $state["${key}:$($p.N)"] = @{ request_id = $Matches[1]; sent_at = (Get-Date).ToUniversalTime().ToString("o") }
        $sent++
      } else {
        Write-Warning "[$slug] phase $($p.N) did not report status=200; not recorded."
      }
    }
  }
}

if ($Send -and $sent -gt 0) {
  New-Item -ItemType Directory -Force -Path (Split-Path $statePath) | Out-Null
  $state | ConvertTo-Json -Depth 5 | Set-Content -Path $statePath -Encoding UTF8
}
Write-Host "done. dispatched=$sent (use -Send to post)"
