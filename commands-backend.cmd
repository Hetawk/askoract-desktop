@echo off
setlocal
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0commands-backend.ps1" %*
exit /b %ERRORLEVEL%
