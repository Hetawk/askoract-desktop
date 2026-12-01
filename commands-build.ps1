#Requires -Version 5.1
<#
.SYNOPSIS
  Build a Tauri release installer, then optionally clean generated outputs.
#>
$ErrorActionPreference = "Stop"
Set-Location -LiteralPath $PSScriptRoot

$env:CARGO_TARGET_DIR = Join-Path $PSScriptRoot "src-tauri\target"
& npm run tauri -- build
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host ""
Write-Host "Build output files:"
$bundle = Join-Path $PSScriptRoot "src-tauri\target\release\bundle"
if (Test-Path -LiteralPath $bundle) {
  Get-ChildItem -Path $bundle -Recurse -File -Include *.msi, *.exe |
    ForEach-Object { $_.FullName }
}

Write-Host ""
Write-Host "Install the app, then close it. Press Enter to remove generated build outputs; Ctrl+C keeps them for later."
[void][System.Console]::ReadLine()

& cargo clean --manifest-path (Join-Path $PSScriptRoot "src-tauri\Cargo.toml")
$dist = Join-Path $PSScriptRoot "dist"
if (Test-Path -LiteralPath $dist) {
  Remove-Item -LiteralPath $dist -Recurse -Force
}
Write-Host "Generated Tauri and frontend build outputs cleaned."
