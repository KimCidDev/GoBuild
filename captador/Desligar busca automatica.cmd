@echo off
chcp 65001 >nul
title Desligar busca automatica - Go! Build
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0captador-notas.ps1" -Desagendar %*
echo.
pause
