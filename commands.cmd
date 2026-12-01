@echo off
REM Thin Windows entry → shared Node launcher (see run/commands.mjs).
REM PATHEXT makes `.\commands` resolve to this file instead of the Unix stub.
setlocal
cd /d "%~dp0"
node "%~dp0run\commands.mjs" %*
exit /b %ERRORLEVEL%
