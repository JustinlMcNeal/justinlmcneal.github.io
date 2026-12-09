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

  # UTF-8 without BOM, explicit: Windows PowerShell 5.1 Get-Content/Set-Content default to ANSI/BOM and
  # turn em dashes etc. into mojibake. Keep every other byte (incl. line endings) unchanged.
  $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
  $raw = [System.IO.File]::ReadAllText($phasesFile, $utf8NoBom)
  if ($raw.Length -gt 0 -and $raw[0] -eq [char]0xFEFF) { $raw = $raw.Substring(1) }
  # Work on the whole text (no line splitting, so CRLF and the newline after the row stay intact).
  # (?m) makes ^ match at each line start; [^\S\r\n] is horizontal whitespace; [^|\r\n] never crosses a line.
  $rowPattern = "(?m)^(\|\s*$Phase\s*\|[^|\r\n]*\|)[^\S\r\n]*[^|\r\n]*?[^\S\r\n]*(\|)"
  $rowRegex = New-Object System.Text.RegularExpressions.Regex($rowPattern)
  $hits = $rowRegex.Matches($raw).Count
  if ($hits -eq 0) { throw "Phase $Phase row not found in $phasesFile" }
  if ($hits -gt 1) { throw "Phase $Phase row matched $hits times in $phasesFile; refusing to guess" }
  $safeStatus = $Status.Replace('$', '$$')
  $updatedText = $rowRegex.Replace($raw, ('${1} ' + $safeStatus + ' ${2}'), 1)
  [System.IO.File]::WriteAllText($phasesFile, $updatedText, $utf8NoBom)
  Write-Host "Updated $phasesFile phase $Phase -> $Status"
}
finally {
  if ($acquired) { try { $mutex.ReleaseMutex() } catch {} }
  $mutex.Dispose()
}

if ($Chain) {
  & (Join-Path $PSScriptRoot "next.ps1") -Send -PlansRoot $PlansRoot
}
