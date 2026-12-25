@echo off
rem Double-click to run Dayfly. Close the window to stop it.
cd /d "%~dp0"
where node >nul 2>nul || (echo Dayfly needs Node 22.13 or newer: https://nodejs.org & pause & exit /b 1)
if not exist node_modules call npm install
if not exist app\dist\index.html call npm run build
start "" /min cmd /c "timeout /t 2 >nul & start http://localhost:4830/?sim=1"
node server/index.mjs
pause
