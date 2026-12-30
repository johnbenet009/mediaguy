@echo off
cd /d "%~dp0portable"
tar.exe -a -cf ..\MediaGuy-Windows-x64-test.zip --exclude=app/public/virtual-camera MediaGuy.exe TESTING.txt runtime desktop app node_modules
