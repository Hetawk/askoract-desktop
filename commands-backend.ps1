#Requires -Version 5.1
# Deprecated alias → ./commands backend
$ErrorActionPreference = "Stop"
Set-Location -LiteralPath $PSScriptRoot
$forward = @("backend") + @($args)
& node (Join-Path $PSScriptRoot "run\commands.mjs") @forward
exit $LASTEXITCODE
