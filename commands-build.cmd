@echo off
setlocal
cd /d "%~dp0"
node "%~dp0run\build.mjs" %*
exit /b %ERRORLEVEL%
