@echo off
REM Windows cmd entry for ./commands → run/commands.mjs
REM Prefer: PowerShell ./commands (hits commands.ps1). This .cmd is for cmd.exe.
setlocal
cd /d "%~dp0"
node "%~dp0run\commands.mjs" %*
exit /b %ERRORLEVEL%
