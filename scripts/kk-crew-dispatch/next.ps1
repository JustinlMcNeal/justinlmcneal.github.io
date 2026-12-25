# Dispatch the next eligible phase(s) of every plan whose README has "**Auto-chain:** on".
# Default is a dry run; pass -Send to post.
# Eligible = Status "Not started", every Depends Done, not already dispatched, and not under "**Gated phases:**" unless "**Auto-run-gated:** on".
# A plan with any Blocked or dispatched-but-not-Done phase waits.
# Batching (Justin 2026-12-24): one job may carry a chain of consecutive non-gated phases (up to -MaxBatch, default 5),
# stopping before a gated phase, a phase in a parallel group, or a phase whose Depends leave the chain.
# Parallel waves still go out as separate single-phase jobs. -SinglePhase (or -Phase N) keeps one phase per job.
# Every job's context carries an inline brief (PHASES row + ## Phase N spec or legacy PROMPTS block) so the worker need not re-read plan docs.
# The worker marks each phase row Done with mark-phase.ps1 (no -Chain) and passes -Chain only after the last phase of its job.
param(
  [switch]$Send,
  [string]$PlansRoot,
  [string]$Plan,
  [switch]$SinglePhase,
  [int]$Phase = 0,
  [int]$MaxBatch = 5,
  [switch]$ShowBrief
)

$ErrorActionPreference = "Stop"
$repo = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
if (-not $PlansRoot) { $PlansRoot = Join-Path $repo "docs\plans" }
$statePath = Join-Path $env:USERPROFILE ".config\kk-crew-dispatch\dispatched.json"
$utf8 = New-Object System.Text.UTF8Encoding($false)
$leanLine = "Follow .cursor/rules/token-efficiency.mdc; use this inline brief instead of re-reading full plan docs; read large files by narrow line range only; filter test output to summary/failures."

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

# True when phase N shares its Parallel letter (not solo) or a Waves group with another phase that is not Done.
function Test-InParallelGroup($row, $rows, $waves) {
  foreach ($o in $rows) {
    if ($o.N -eq $row.N -or $o.Status -match '^Done') { continue }
    if ($row.Parallel -and $row.Parallel -ne 'solo' -and $o.Parallel -eq $row.Parallel) { return $true }
    foreach ($wg in $waves) {
      if (($wg -contains $row.N) -and ($wg -contains $o.N)) { return $true }
    }
  }
  return $false
}

function Get-PhaseRowText([string]$file, [int]$n) {
  $header = $null
  foreach ($line in [System.IO.File]::ReadAllLines($file, $utf8)) {
    if (-not $header -and $line -match '^\|\s*#\s*\|\s*Phase\s*\|') { $header = $line.Trim() }
    if ($line -match "^\|\s*$n\s*\|") {
      if ($header) { return "$header`n$($line.Trim())" }
      return $line.Trim()
    }
  }
  return "(phase $n row not found in PHASES.md)"
}

function Get-PhaseSection([string]$file, [int]$n) {
  if (-not (Test-Path $file)) { return $null }
  $out = New-Object System.Collections.Generic.List[string]
  $in = $false
  foreach ($line in [System.IO.File]::ReadAllLines($file, $utf8)) {
    if ($line -match '^#{2,3}\s+Phase\s+(\d+)\b') {
      if ($in) { break }
      if ([int]$Matches[1] -eq $n) { $in = $true }
    } elseif ($in -and $line -match '^#{2,3}\s+') {
      break
    }
    if ($in) { $out.Add($line) }
  }
  if (-not $in) { return $null }
  return (($out -join "`n").Trim())
}

function Get-PromptBlock([string]$file, [int]$n) {
  if (-not (Test-Path $file)) { return $null }
  $out = New-Object System.Collections.Generic.List[string]
  $in = $false
  foreach ($line in [System.IO.File]::ReadAllLines($file, $utf8)) {
    if ($line -match '^##\s+Phase\s+(\d+)\b') {
      if ($in) { break }
      if ([int]$Matches[1] -eq $n) { $in = $true }
    }
    if ($in) { $out.Add($line) }
  }
  if (-not $in) { return "(phase $n block not found in PROMPTS.md)" }
  return (($out -join "`n").Trim())
}

function Get-NamedPaths([string]$text) {
  $paths = @()
  foreach ($m in [regex]::Matches($text, '(?<![\w/.-])(?:[\w.-]+/)*[\w.-]+\.(?:ts|tsx|js|mjs|cjs|sql|md|mdc|ps1|json|html|css|yml|yaml)\b')) {
    if ($paths -notcontains $m.Value) { $paths += $m.Value }
  }
  return $paths
}

function Build-Brief([string]$planDir, [string]$key, [int[]]$nums, [int[]]$gated) {
  $phasesFile = Join-Path $planDir "PHASES.md"
  $promptsFile = Join-Path $planDir "PROMPTS.md"
  $hasPrompts = Test-Path $promptsFile
  $sb = New-Object System.Text.StringBuilder
  [void]$sb.AppendLine($leanLine)
  [void]$sb.AppendLine("Read docs/plans/brain/01-foundation/DO-NOT-LIST.md. Plan folder: docs/plans/$key/")
  $allPaths = @()
  foreach ($n in $nums) {
    $rowText = Get-PhaseRowText $phasesFile $n
    $g = if ($gated -contains $n) { "yes" } else { "no" }
    [void]$sb.AppendLine("")
    [void]$sb.AppendLine("=== Phase $n (gated: $g) - PHASES.md row ===")
    [void]$sb.AppendLine($rowText)
    $specText = ""
    if ($hasPrompts) {
      $block = Get-PromptBlock $promptsFile $n
      [void]$sb.AppendLine("=== Phase $n - PROMPTS.md block ===")
      [void]$sb.AppendLine($block)
      $specText = $block
    } else {
      $section = Get-PhaseSection $phasesFile $n
      if ($section) {
        [void]$sb.AppendLine("=== Phase $n - PHASES.md spec ===")
        [void]$sb.AppendLine($section)
        $specText = $section
      }
    }
    foreach ($p in (Get-NamedPaths "$rowText`n$specText")) { if ($allPaths -notcontains $p) { $allPaths += $p } }
  }
  if ($allPaths.Count -gt 0) {
    [void]$sb.AppendLine("")
    [void]$sb.AppendLine("Files named in this brief: $($allPaths -join ', ')")
  }
  return $sb.ToString().TrimEnd()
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

      $text = [System.IO.File]::ReadAllText($readme, $utf8)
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

      if ($Phase -gt 0) {
        $eligible = @($eligible | Where-Object { $_.N -eq $Phase })
        if ($eligible.Count -eq 0) {
          Write-Host "[$slug] phase $Phase is not eligible right now."
          continue
        }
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

      # Each wave member becomes one job: a list of phase numbers (a batch only for a lone, non-gated, non-parallel start).
      $jobs = @()
      foreach ($p in $wave) {
        $chain = @([int]$p.N)
        $canBatch = (-not $SinglePhase) -and ($Phase -le 0) -and ($wave.Count -eq 1) -and
          ($gated -notcontains $p.N) -and (-not (Test-InParallelGroup $p $rows $waves))
        if ($canBatch) {
          while ($chain.Count -lt [math]::Max(1, $MaxBatch)) {
            $last = $chain[$chain.Count - 1]
            $next = @($rows | Where-Object { $_.N -gt $last } | Sort-Object N | Select-Object -First 1)
            if ($next.Count -eq 0) { break }
            $nx = $next[0]
            if ($nx.Status -notmatch '^Not started') { break }
            if ($gated -contains $nx.N) { break }
            if ($state.ContainsKey("${key}:$($nx.N)")) { break }
            $unmet = @($nx.Depends | Where-Object { ($doneNums -notcontains $_) -and ($chain -notcontains $_) })
            if ($unmet.Count -gt 0) { break }
            if (Test-InParallelGroup $nx $rows $waves) { break }
            $chain += [int]$nx.N
          }
        }
        $jobs += ,$chain
      }

      foreach ($chain in $jobs) {
        $nums = @($chain)
        $lead = $nums[0]
        $isGatedPhase = ($gated -contains $lead)
        $isBatch = ($nums.Count -gt 1)
        $list = $nums -join ', '
        if ($isBatch) { $task = "Do KK $slug phases $list (one wake, in order)" }
        else { $task = "Do KK $slug phase $lead" }

        if ($isBatch) {
          $how = "This job covers phases $list in order. Do them one at a time. After each phase's Exit is true, mark THAT row Done with powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan $key -Phase <N> -Status 'Done' (no -Chain), then continue to the next phase in this job. Pass -Chain only after the LAST phase ($($nums[$nums.Count - 1])) is Done. If any Exit fails or a hard blocker stops you, mark that phase -Status 'Blocked (<short reason>)' without -Chain and stop; do not start later phases. Do not do phases outside $list."
        } else {
          $how = "One phase only; do not do another phase yourself. When Exit is true, run powershell -NoProfile -File scripts/kk-crew-dispatch/mark-phase.ps1 -Plan $key -Phase $lead -Status 'Done' -Chain from the repo root (or if blocked, mark -Status 'Blocked (<short reason>)' without -Chain and stop)."
        }

        if ($isGatedPhase -and $autoRunGated) {
          $ctx = "Auto-chained by next.ps1 (Auto-run-gated: on; owner standing go active for this plan). Follow the inline brief below (docs/plans/$key PROMPTS.md phase $lead block and PHASES.md Exit/Do not). $how You ARE authorized to run the live DB/Edge/cron commands specified in phase $lead PROMPTS via local CLI/Node/.env scripts. Never write to marketplaces, spend money, send customer email/push, push to main, or print secrets unless PROMPTS explicitly says so."
        } else {
          $ctx = "Auto-chained by next.ps1. Follow the inline brief below (docs/plans/$key PHASES.md / phase spec Exit/Do not). $how Then stop. Do not apply migrations, deploy, schedule crons, send email, push to main, or write to marketplaces unless the phase spec says so."
        }
        $brief = Build-Brief $planDir.FullName $key $nums $gated
        $ctx = "$ctx`n`n$brief"

        if (-not $Send) {
          $tag = if ($isGatedPhase) { " [AUTO-GATED]" } else { "" }
          $btag = if ($isBatch) { " [batch of $($nums.Count)]" } else { "" }
          Write-Host "[$slug] DRY RUN would dispatch: $task$tag$btag (brief $($brief.Length) chars)"
          if ($ShowBrief) { Write-Host "----- context -----"; Write-Host $ctx; Write-Host "----- end context -----" }
          continue
        }

        # send.ps1 prints with Write-Host, so capture every stream (*>&1), not just stdout.
        $out = & (Join-Path $PSScriptRoot "send.ps1") -Task $task -Context $ctx *>&1 | Out-String
        Write-Host $out.Trim()
        if ($out -match 'status=200 request_id=(\S+)') {
          foreach ($n in $nums) {
            $state["${key}:$n"] = @{ request_id = $Matches[1]; sent_at = (Get-Date).ToUniversalTime().ToString("o") }
          }
          $sent++
          Save-State $statePath $state
        } else {
          Write-Warning "[$slug] phase $list did not report status=200; not recorded."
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
