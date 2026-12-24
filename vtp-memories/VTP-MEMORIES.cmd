@echo off
chcp 65001 >nul
title VTP Memories
cd /d "%~dp0"
where node >nul 2>nul || (echo Chua co Node.js. Hay cai ban LTS tu https://nodejs.org roi mo lai. & pause & exit /b 1)
if not exist node_modules\vite (echo Dang cai lan dau, cho khoang mot phut... & call npm install --no-audit --no-fund --loglevel=error || (pause & exit /b 1))
node tools\start.mjs
if errorlevel 1 pause
