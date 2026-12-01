#Requires -Version 5.1
# Deprecated alias → ./commands build
$ErrorActionPreference = "Stop"
Set-Location -LiteralPath $PSScriptRoot
$forward = @("build") + @($args)
& node (Join-Path $PSScriptRoot "run\commands.mjs") @forward
exit $LASTEXITCODE
