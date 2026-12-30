@echo off
cd /d "%~dp0"
if exist target\release\mediaguy-lab.exe (
  target\release\mediaguy-lab.exe %*
) else (
  call npm.cmd start
)
if errorlevel 1 pause

