@echo off
chcp 65001 >nul
title Captador de notas - Go! Build
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0captador-notas.ps1" %*
echo.
pause
