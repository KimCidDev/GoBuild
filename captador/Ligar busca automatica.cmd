@echo off
chcp 65001 >nul
title Ligar busca automatica - Go! Build
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0captador-notas.ps1" -Agendar %*
echo.
pause
