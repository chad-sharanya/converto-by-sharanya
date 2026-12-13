@echo off
cd /d "%~dp0"
start "" "http://127.0.0.1:4180/"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0serve.ps1" -Port 4180
