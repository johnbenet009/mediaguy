@echo off
cd /d "%~dp0"
if exist desktop\target\release\mediaguy.exe (
  desktop\target\release\mediaguy.exe %*
) else (
  portable\MediaGuy.exe %*
)
if errorlevel 1 pause
