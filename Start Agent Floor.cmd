@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js 20 or newer is needed: https://nodejs.org & pause & exit /b 1)
node ensure-running.mjs --open || pause
