@echo off
rem Serves Prelims PYQ on your Wi-Fi so a phone on the same network can open it.
rem On the laptop itself you do not need this: just open "Open Prelims PYQ.html".
setlocal
cd /d "%~dp0"
title Prelims PYQ - phone access

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Install it from https://nodejs.org and run this again.
  pause
  exit /b 1
)
if not exist node_modules (
  echo Installing, first time only...
  call npm.cmd install
  if errorlevel 1 ( pause & exit /b 1 )
)
if not exist dist\index.html (
  echo Building the app...
  call npm.cmd run build
  if errorlevel 1 ( pause & exit /b 1 )
)

echo.
echo  On your phone, connect to the same Wi-Fi as this laptop and open the
echo  "Network" address printed below, for example http://192.168.1.20:4173
echo  If Windows asks about the firewall, choose "Allow".
echo  Keep this window open while you use it. Close it to stop.
echo.
call npx.cmd vite preview --host --port 4173
pause
