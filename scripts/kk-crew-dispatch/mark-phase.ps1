# Atomically update ONE row's Status in a plan's PHASES.md under a Windows mutex
# (prevents parallel wave jobs from overwriting each other's Status updates),
# and optionally chain next.ps1 -Send.
param(
  [Parameter(Mandatory = $true)][string]$Plan,
  [Parameter(Mandatory = $true)][int]$Phase,
  [string]$Status = "Done",
  [switch]$Chain,
  [string]$PlansRoot
)

$ErrorActionPreference = "Stop"
$repo = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
if (-not $PlansRoot) { $PlansRoot = Join-Path $repo "docs\plans" }

function Find-PlanDir([string]$root, [string]$query) {
  $norm = ($query -replace '[^a-zA-Z0-9]', '').ToLowerInvariant()
  $found = @()
  foreach ($domainDir in Get-ChildItem $root -Directory) {
    foreach ($planDir in Get-ChildItem $domainDir.FullName -Directory | Where-Object { $_.Name -match '^\d+[a-z]?-' }) {
      $key = "$($domainDir.Name)/$($planDir.Name)"
      $slug = "$($domainDir.Name)/$($planDir.Name -replace '^\d+[a-z]?-','')"
      $num = ($planDir.Name -replace '^(\d+[a-z]?)-.*', '$1')
      $targets = @(
        $key,
        $slug,
        $planDir.Name,
        ($planDir.Name -replace '^\d+[a-z]?-',''),
        $num,
        "$($domainDir.Name)/$num"
      ) | ForEach-Object { ($_ -replace '[^a-zA-Z0-9]', '').ToLowerInvariant() }
      if ($targets -contains $norm) {
        $found += $planDir.FullName
      }
    }
  }
  if ($found.Count -eq 0) { throw "No plan folder matched '$query' under $root" }
  if ($found.Count -gt 1) { throw "Ambiguous plan '$query': matched $($found -join ', ')" }
  return $found[0]
}

if ($Status -eq "Done") {
  $Status = "Done ($((Get-Date).ToString('yyyy-MM-dd')))"
}

$planPath = Find-PlanDir $PlansRoot $Plan
$phasesFile = Join-Path $planPath "PHASES.md"
if (-not (Test-Path $phasesFile)) { throw "Missing $phasesFile" }

$mutex = New-Object System.Threading.Mutex($false, "Local\KKCrewPhasesFileLock")
$acquired = $false
try {
  try {
    $acquired = $mutex.WaitOne(30000)
  } catch [System.Threading.AbandonedMutexException] {
    $acquired = $true
  }
  if (-not $acquired) { throw "Timed out waiting for Local\KKCrewPhasesFileLock" }

  $lines = Get-Content $phasesFile
  $updated = $false
  $out = @()
  foreach ($line in $lines) {
    if ($line -match "^(\|\s*$Phase\s*\|[^|]*\|)\s*[^|]*\s*(\|.*)$") {
      $out += ($Matches[1] + " $Status " + $Matches[2])
      $updated = $true
    } else {
      $out += $line
    }
  }
  if (-not $updated) { throw "Phase $Phase row not found in $phasesFile" }
  Set-Content -Path $phasesFile -Value $out -Encoding UTF8
  Write-Host "Updated $phasesFile phase $Phase -> $Status"
}
finally {
  if ($acquired) { try { $mutex.ReleaseMutex() } catch {} }
  $mutex.Dispose()
}

if ($Chain) {
  & (Join-Path $PSScriptRoot "next.ps1") -Send -PlansRoot $PlansRoot
}
