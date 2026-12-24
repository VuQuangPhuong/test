@echo off
chcp 65001 >nul
title VTP Memories
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install.ps1"
pause
