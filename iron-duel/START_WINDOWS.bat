@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
 echo Please install Node.js 22 or newer from nodejs.org
 pause
 exit /b 1
)
if not exist node_modules (
 call npm install
 if errorlevel 1 (
  pause
  exit /b 1
 )
)
echo Open http://127.0.0.1:8787 in two browser tabs.
call npm start
pause
