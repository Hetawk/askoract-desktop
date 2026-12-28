@echo off
REM Windows: double-click to start Acuract (AskOrAct Desktop).
REM Installs missing local dependencies, opens the Spark tunnel, starts the
REM local API and the app window. Closing this window stops what it started.
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 22 is needed. Install it from https://nodejs.org, then try again.
  pause
  exit /b 1
)
node "%~dp0run\commands.mjs" %*
set CODE=%ERRORLEVEL%
if not "%CODE%"=="0" (
  echo.
  echo Acuract stopped with an error ^(code %CODE%^). Read the lines above.
  pause
)
exit /b %CODE%
