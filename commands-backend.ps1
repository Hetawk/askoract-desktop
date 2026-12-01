#Requires -Version 5.1
<#
.SYNOPSIS
  Start the loopback AskOrAct feedback API (or pass flags to run_backend.py).
.DESCRIPTION
  Resolves a Python interpreter (parent venv first, then py -3 / python) and
  runs scripts/run_backend.py, which loads allowlisted keys from desktop/.env
  then the parent .env. Never prints secret values.
#>
$ErrorActionPreference = "Stop"
Set-Location -LiteralPath $PSScriptRoot

function Resolve-BackendPython {
  $candidates = @(
    (Join-Path $PSScriptRoot "..\.venv\Scripts\python.exe"),
    (Join-Path $PSScriptRoot ".venv\Scripts\python.exe")
  )
  foreach ($path in $candidates) {
    if (Test-Path -LiteralPath $path) {
      return (Resolve-Path -LiteralPath $path).Path
    }
  }

  foreach ($launcher in @("py", "python3", "python")) {
    $cmd = Get-Command $launcher -ErrorAction SilentlyContinue
    if (-not $cmd) { continue }
    if ($launcher -eq "py") {
      return @("py", "-3")
    }
    return @($cmd.Source)
  }

  throw "No Python interpreter found. Create ../.venv or install Python 3.10+."
}

$python = Resolve-BackendPython
$script = Join-Path $PSScriptRoot "scripts\run_backend.py"
$env:PYTHONDONTWRITEBYTECODE = "1"

if ($python -is [System.Array]) {
  & $python[0] $python[1] $script @args
} else {
  & $python $script @args
}
exit $LASTEXITCODE
