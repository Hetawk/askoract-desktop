#Requires -Version 5.1
<#
.SYNOPSIS
  Thin PowerShell stub → shared Node launcher (run/commands.mjs).
.EXAMPLE
  .\commands
.EXAMPLE
  .\commands --tauri
.EXAMPLE
  npm run start
#>
$ErrorActionPreference = "Stop"
Set-Location -LiteralPath $PSScriptRoot
& node (Join-Path $PSScriptRoot "run\commands.mjs") @args
exit $LASTEXITCODE
