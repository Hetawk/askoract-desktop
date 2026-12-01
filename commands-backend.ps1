#Requires -Version 5.1
$ErrorActionPreference = "Stop"
Set-Location -LiteralPath $PSScriptRoot
& node (Join-Path $PSScriptRoot "run\backend.mjs") @args
exit $LASTEXITCODE
