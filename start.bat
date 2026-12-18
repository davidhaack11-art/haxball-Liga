@echo off
chcp 65001 >nul
title Haxball Liga - Raum
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo Node.js fehlt noch. Bitte einmal die LTS-Version installieren, danach start.bat nochmal doppelklicken.
  start "" "https://nodejs.org"
  pause
  exit /b
)
if not exist node_modules (
  echo Erster Start: lade benoetigte Dateien herunter, dauert kurz ...
  call npm install --omit=dev --no-fund --no-audit
)
node server.js
pause
