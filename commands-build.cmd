@echo off
REM Deprecated alias → ./commands build
setlocal
cd /d "%~dp0"
node "%~dp0run\commands.mjs" build %*
exit /b %ERRORLEVEL%
