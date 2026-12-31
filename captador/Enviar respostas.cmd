@echo off
chcp 65001 >nul
title Enviar respostas das notas - Go! Build
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0captador-notas.ps1" -Responder %*
echo.
pause
