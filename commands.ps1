#Requires -Version 5.1
<#
.SYNOPSIS
  Start the local AskOrAct feedback API (if needed) and the desktop frontend.
.PARAMETER Frontend
  vite  — browser UI via Vite on http://127.0.0.1:1420 (default on Windows;
          reliable when Tauri/libclang is unavailable)
  tauri — native Tauri window + Vite (requires Rust and Tauri prerequisites)
.EXAMPLE
  .\commands.ps1
.EXAMPLE
  .\commands.ps1 -Frontend tauri
.EXAMPLE
  npm run start
#>
param(
  [ValidateSet("vite", "tauri")]
  [string]$Frontend = "vite"
)

$ErrorActionPreference = "Stop"
Set-Location -LiteralPath $PSScriptRoot

$script:BackendProcess = $null
$script:AppStarted = $false
$env:CARGO_TARGET_DIR = Join-Path $PSScriptRoot "src-tauri\target\dev"
$env:PYTHONDONTWRITEBYTECODE = "1"

function Test-ApiReady {
  try {
    $response = Invoke-WebRequest -Uri "http://127.0.0.1:8765/health" `
      -UseBasicParsing -TimeoutSec 1 -ErrorAction Stop
    $body = $response.Content
    return ($body -match '"ok"\s*:\s*true') -and `
      ($body -match '"clinical_readiness"\s*:\s*false')
  } catch {
    return $false
  }
}

function Stop-OwnedBackend {
  if ($null -eq $script:BackendProcess) { return }
  try {
    if (-not $script:BackendProcess.HasExited) {
      Stop-Process -Id $script:BackendProcess.Id -Force -ErrorAction SilentlyContinue
      $script:BackendProcess.WaitForExit(5000) | Out-Null
    }
  } catch {
    # Best-effort cleanup only.
  } finally {
    $script:BackendProcess = $null
  }
}

function Invoke-CargoCleanDev {
  if (-not $script:AppStarted) { return }
  if ($Frontend -ne "tauri") { return }
  try {
    & cargo clean --manifest-path (Join-Path $PSScriptRoot "src-tauri\Cargo.toml")
    if ($LASTEXITCODE -ne 0) {
      Write-Error "Could not clean the generated Tauri build cache."
    }
  } catch {
    Write-Host "Could not clean the generated Tauri build cache." -ForegroundColor Yellow
  }
}

try {
  if (Test-ApiReady) {
    Write-Host "Reusing the local AskOrAct feedback API."
  } else {
    Write-Host "Starting the local AskOrAct feedback API..."
    $backendLauncher = Join-Path $PSScriptRoot "commands-backend.ps1"
    $script:BackendProcess = Start-Process -FilePath "powershell.exe" `
      -ArgumentList @(
        "-NoProfile",
        "-ExecutionPolicy", "Bypass",
        "-File", $backendLauncher
      ) `
      -WorkingDirectory $PSScriptRoot `
      -PassThru `
      -WindowStyle Hidden

    $ready = $false
    for ($attempt = 0; $attempt -lt 30; $attempt++) {
      if (Test-ApiReady) {
        $ready = $true
        break
      }
      if ($script:BackendProcess.HasExited) {
        Write-Error "The feedback API stopped before becoming ready."
        exit 1
      }
      Start-Sleep -Seconds 1
    }
    if (-not $ready) {
      Write-Error "The feedback API did not become ready within 30 seconds."
      exit 1
    }
  }

  $script:AppStarted = $true
  if ($Frontend -eq "tauri") {
    Write-Host "Starting Tauri + Vite (http://127.0.0.1:1420)..."
    Write-Host "If libclang/Rust prerequisites are missing, use: .\commands.ps1 -Frontend vite"
    & npm run tauri -- dev
    $exitCode = $LASTEXITCODE
  } else {
    Write-Host "Starting Vite UI at http://127.0.0.1:1420 (backend on :8765)..."
    Write-Host "For the native Tauri window (when Rust/libclang are ready): .\commands.ps1 -Frontend tauri"
    & npm run dev
    $exitCode = $LASTEXITCODE
  }
  exit $exitCode
} finally {
  Stop-OwnedBackend
  Invoke-CargoCleanDev
}
