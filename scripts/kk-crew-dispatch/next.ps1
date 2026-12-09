# Dispatch the next eligible phase(s) of every plan whose README has "**Auto-chain:** on".
# Each phase goes out as its own Smojo job (one phase per job). Default is a dry run; pass -Send to post.
# Eligible = Status "Not started", every Depends Done, not already dispatched, and not under "**Gated phases:**" unless "**Auto-run-gated:** on".
# A plan with any Blocked or dispatched-but-not-Done phase waits.
param(
  [switch]$Send,
  [string]$PlansRoot,
  [string]$Plan
)

$ErrorActionPreference = "Stop"
$repo = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
if (-not $PlansRoot) { $PlansRoot = Join-Path $repo "docs\plans" }
$statePath = Join-Path $env:USERPROFILE ".config\kk-crew-dispatch\dispatched.json"

function Read-State([string]$path) {
  $map = @{}
  if (Test-Path $path) {
    $raw = [System.IO.File]::ReadAllText($path, (New-Object System.Text.UTF8Encoding($false)))
    if ($raw -and $raw.Trim()) {
      (ConvertFrom-Json $raw).PSObject.Properties | ForEach-Object { $map[$_.Name] = $_.Value }
    }
  }
  return $map
}

function Save-State([string]$path, [hashtable]$map) {
  New-Item -ItemType Directory -Force -Path (Split-Path $path) | Out-Null
  [System.IO.File]::WriteAllText($path, ($map | ConvertTo-Json -Depth 5), (New-Object System.Text.UTF8Encoding($false)))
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

function Read-Waves([string]$file) {
  $groups = @()
  $inWaves = $false
  foreach ($line in Get-Content $file) {
    if ($line -match '^\s*##\s+Waves\b') { $inWaves = $true; continue }
    if ($inWaves -and $line -match '^\s*##\s+') { break }
    if (-not $inWaves) { continue }
    if ($line -notmatch '^\|\s*Wave\s+\d+') { continue }
    $c = $line.Split('|') | ForEach-Object { $_.Trim() }
    if ($c.Count -lt 3) { continue }
    $nums = @([regex]::Matches($c[2], '\d+') | ForEach-Object { [int]$_.Value })
    if ($nums.Count -gt 0) { $groups += ,$nums }
  }
  return $groups
}

$mutex = $null
$acquired = $false
$sent = 0

try {
  if ($Send) {
    $mutex = New-Object System.Threading.Mutex($false, "Local\KKCrewDispatchNextLock")
    try {
      $acquired = $mutex.WaitOne(30000)
    } catch [System.Threading.AbandonedMutexException] {
      $acquired = $true
    }
    if (-not $acquired) {
      throw "Timed out waiting for dispatch lock (Local\KKCrewDispatchNextLock)."
    }
  }

  $state = Read-State $statePath

  foreach ($domainDir in Get-ChildItem $PlansRoot -Directory) {
    foreach ($planDir in Get-ChildItem $domainDir.FullName -Directory | Where-Object { $_.Name -match '^\d+[a-z]?-' }) {
      $readme = Join-Path $planDir.FullName "README.md"
      $phasesFile = Join-Path $planDir.FullName "PHASES.md"
      if (-not (Test-Path $readme) -or -not (Test-Path $phasesFile)) { continue }

      $slug = "$($domainDir.Name)/$($planDir.Name -replace '^\d+[a-z]?-','')"
      $key = "$($domainDir.Name)/$($planDir.Name)"
      if ($Plan) {
        $normFilter = ($Plan -replace '[^a-zA-Z0-9]', '').ToLowerInvariant()
        $numPart = ($planDir.Name -replace '^(\d+[a-z]?)-.*', '$1')
        $matchTargets = @(
          $key,
          $slug,
          $planDir.Name,
          ($planDir.Name -replace '^\d+[a-z]?-',''),
          $numPart,
          "$($domainDir.Name)/$numPart"
        ) | ForEach-Object { ($_ -replace '[^a-zA-Z0-9]', '').ToLowerInvariant() }
        if ($matchTargets -notcontains $normFilter) { continue }
      }

      $text = Get-Content $readme -Raw
      if ($text -notmatch '(?im)^\*\*Auto-chain:\*\*\s*on\b') { continue }

      $autoRunGated = ($text -match '(?im)^\*\*Auto-run-gated:\*\*\s*on\b')
      $gated = @()
      if ($text -match '(?im)^\*\*Gated phases:\*\*\s*(.*)$') {
        $gated = @([regex]::Matches($Matches[1], '\d+') | ForEach-Object { [int]$_.Value })
      }

      $rows = Read-Phases $phasesFile
      $waves = Read-Waves $phasesFile
      $doneNums = @($rows | Where-Object { $_.Status -match '^Done' } | ForEach-Object { $_.N })

      if (($rows | Where-Object { $_.Status -notmatch '^Done' }).Count -eq 0) {
        Write-Host "[$slug] all phases Done."
        continue
      }

      $blocked = @($rows | Where-Object { $_.Status -match '^Blocked' })
      if ($blocked.Count -gt 0) {
        Write-Host "[$slug] HALTED: phase $($blocked[0].N) is $($blocked[0].Status). Resolve before resuming."
        continue
      }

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

      if (-not $autoRunGated) {
        foreach ($g in ($ready | Where-Object { $gated -contains $_.N })) {
          Write-Host "[$slug] WAITING ON OWNER: phase $($g.N) is gated. Dispatch it by hand when ready."
        }
        $eligible = @($ready | Where-Object { $gated -notcontains $_.N } | Sort-Object N)
      } else {
        $eligible = @($ready | Sort-Object N)
      }

      if ($eligible.Count -eq 0) {
        Write-Host "[$slug] nothing eligible right now."
        continue
      }

      $first = $eligible[0]
      if ($first.Parallel -eq 'solo' -or ($gated -contains $first.N)) {
        $wave = @($first)
      } else {
        $waveGroup = @()
        foreach ($wg in $waves) {
          if ($wg -contains $first.N) { $waveGroup = $wg; break }
        }
        $wave = @($eligible | Where-Object {
          $_.Parallel -ne 'solo' -and
          ($gated -notcontains $_.N) -and
          ($_.Parallel -eq $first.Parallel -or ($waveGroup -contains $_.N))
        } | Select-Object -First 3)
      }

      foreach ($p in $wave) {
        $isGatedPhase = ($gated -contains $p.N)
        $task = "Do KK $slug phase $($p.N)"
        if ($isGatedPhase -and $autoRunGated) {
          $ctx = "Auto-chained by next.ps1 (Auto-run-gated: on; owner standing go active for this plan). Follow docs/plans/$key/PROMPTS.md phase $($p.N) block and PHASES.md Exit/Do not. One phase only; do not do another phase yourself. You ARE authorized to run the live DB/Edge/cron commands specified in phase $($p.N) PROMPTS via local CLI/Node/.env scripts. When Exit is true, run powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan $key -Phase $($p.N) -Status 'Done' -Chain from the repo root (or if a hard blocker stops you, run it with -Status 'Blocked (<short reason>)' without -Chain and stop). Never write to marketplaces, spend money, send customer email/push, push to main, or print secrets unless PROMPTS explicitly says so."
        } else {
          $ctx = "Auto-chained by next.ps1. Follow docs/plans/$key/PROMPTS.md phase $($p.N) block and PHASES.md Exit/Do not. One phase only; do not do another phase yourself. When Exit is true, run powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan $key -Phase $($p.N) -Status 'Done' -Chain from the repo root (or if blocked, mark -Status 'Blocked (<short reason>)' without -Chain and stop). Then stop. Do not apply migrations, deploy, schedule crons, send email, push to main, or write to marketplaces unless the PROMPTS block says so."
        }

        if (-not $Send) {
          $tag = if ($isGatedPhase) { " [AUTO-GATED]" } else { "" }
          Write-Host "[$slug] DRY RUN would dispatch: $task$tag"
          continue
        }

        # send.ps1 prints with Write-Host, so capture every stream (*>&1), not just stdout.
        $out = & (Join-Path $PSScriptRoot "send.ps1") -Task $task -Context $ctx *>&1 | Out-String
        Write-Host $out.Trim()
        if ($out -match 'status=200 request_id=(\S+)') {
          $state["${key}:$($p.N)"] = @{ request_id = $Matches[1]; sent_at = (Get-Date).ToUniversalTime().ToString("o") }
          $sent++
          Save-State $statePath $state
        } else {
          Write-Warning "[$slug] phase $($p.N) did not report status=200; not recorded."
        }
      }
    }
  }
}
finally {
  if ($Send -and $sent -gt 0) {
    Save-State $statePath $state
  }
  if ($acquired -and $mutex) {
    try { $mutex.ReleaseMutex() } catch {}
  }
  if ($mutex) {
    $mutex.Dispose()
  }
}

Write-Host "done. dispatched=$sent (use -Send to post)"
