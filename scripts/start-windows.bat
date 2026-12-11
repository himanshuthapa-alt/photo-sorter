@echo off
:: Double-click to start Photo Sorter (starts Docker Desktop first if needed) and open it in the browser.
title Photo Sorter
echo Starting Photo Sorter... please wait.
docker version >nul 2>&1
if errorlevel 1 (
  start "" "C:\Program Files\Docker\Docker\Docker Desktop.exe"
  echo Waiting for Docker to start...
  :wait
  timeout /t 3 /nobreak >nul
  docker version >nul 2>&1
  if errorlevel 1 goto wait
)
cd /d "%~dp0.."
docker compose up -d --build
if errorlevel 1 (
  echo.
  echo Something went wrong. Check that the PHOTO_DIR in .env exists and has a "Photos" folder.
  pause
  exit /b 1
)
timeout /t 3 /nobreak >nul
start "" http://localhost:5177
