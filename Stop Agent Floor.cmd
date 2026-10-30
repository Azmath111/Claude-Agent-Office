@echo off
for /f "tokens=5" %%p in ('netstat -ano ^| findstr /r /c:"127.0.0.1:4317 .*LISTENING"') do taskkill /PID %%p /F >nul && echo Agent floor stopped (PID %%p).
ping -n 3 127.0.0.1 >nul
