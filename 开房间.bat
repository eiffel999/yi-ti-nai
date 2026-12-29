@echo off
chcp 65001 >nul
title YiTiNai Host
cd /d "%~dp0"
set "NODE=node"
if exist "runtime\node.exe" set "NODE=runtime\node.exe"
if not exist "node_modules\ws" call npm install --omit=dev
if not exist "node_modules\ws" goto nonode
"%NODE%" server\server.mjs 7777 --open
echo.
pause
exit /b
:nonode
echo.
echo Node.js 20 or newer is required: https://nodejs.org
echo Or download the ready-to-play package from the Releases page.
pause
