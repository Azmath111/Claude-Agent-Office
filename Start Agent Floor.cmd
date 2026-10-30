@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js is not on PATH. & pause & exit /b 1)
node ensure-running.mjs
ping -n 3 127.0.0.1 >nul
start "" http://127.0.0.1:4317/
