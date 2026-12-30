@echo off
cd /d "%~dp0"
call "%ProgramFiles(x86)%\Microsoft Visual Studio\2022\BuildTools\VC\Auxiliary\Build\vcvars64.bat" || exit /b 1
cl /nologo /EHsc /O2 probe.cpp d3d11.lib || exit /b 1
"%USERPROFILE%\.cargo\bin\cargo.exe" build --release
