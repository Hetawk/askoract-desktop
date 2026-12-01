@echo off
REM Deprecated alias → ./commands backend
setlocal
cd /d "%~dp0"
node "%~dp0run\commands.mjs" backend %*
exit /b %ERRORLEVEL%
