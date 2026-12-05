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

rem Always rebuild, so the phone gets the app and questions as they are now, not as they were last built.
echo Building the app, a few seconds...
call npm.cmd run build
if errorlevel 1 (
  echo.
  echo  The app could not be built, so there is nothing to serve. The message above says why.
  pause
  exit /b 1
)

echo.
echo  On your phone, connect to the same Wi-Fi as this laptop and open the
echo  "Network" address printed below, for example http://192.168.1.20:4173
echo  If Windows asks about the firewall, choose "Allow".
echo.
echo  Two things to know about using the app this way:
echo.
echo   1. It works only while this window is open and the phone is on this Wi-Fi.
echo      It cannot be kept on the phone for use without a connection.
echo.
echo   2. The phone keeps your answers under that address. If the laptop gets a
echo      different address (another Wi-Fi, or the router hands out a new number),
echo      the phone opens an empty app, though the answers are still stored under
echo      the old address. So on the phone, every few days, open the Me tab and
echo      tap "Export progress"; "Import a backup" brings the answers back.
echo.
echo  Close this window to stop.
echo.
call npx.cmd vite preview --host --port 4173 --strictPort
if errorlevel 1 (
  echo.
  echo  The app could not be served. If the message above says port 4173 is in use,
  echo  this window is probably open already: close the other one and try again.
)
pause
