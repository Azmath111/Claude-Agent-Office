@echo off
cd /d "%~dp0"
node ensure-running.mjs --stop
ping -n 3 127.0.0.1 >nul
