@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js was not found. Opening index.html directly...
  start "" "%~dp0index.html"
  exit /b 0
)
start "" "http://127.0.0.1:4173/"
node server.mjs 4173
endlocal
