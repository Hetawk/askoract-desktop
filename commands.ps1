#Requires -Version 5.1
<#
.SYNOPSIS
  Windows PowerShell entry for ./commands → run/commands.mjs

.DESCRIPTION
  PowerShell resolves ./commands to this script (not the extensionless Unix
  stub), so the "Select an app" picker does not appear.

.EXAMPLE
  ./commands
.EXAMPLE
  ./commands build
.EXAMPLE
  ./commands backend --check-config
#>
$ErrorActionPreference = "Stop"
Set-Location -LiteralPath $PSScriptRoot
& node (Join-Path $PSScriptRoot "run\commands.mjs") @args
exit $LASTEXITCODE
