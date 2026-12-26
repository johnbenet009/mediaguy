@echo off
setlocal
set "MSBUILD=C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools\MSBuild\Current\Bin\MSBuild.exe"
if not exist "%MSBUILD%" (
  echo Visual Studio 2022 Build Tools are required.
  exit /b 1
)
"%MSBUILD%" "%~dp0MediaGuyVirtualCamera.vcxproj" /t:Rebuild /p:Configuration=Release /p:Platform=x64 /p:WindowsTargetPlatformVersion=10.0.26100.0
if errorlevel 1 exit /b %errorlevel%
"%MSBUILD%" "%~dp0MediaSource\MediaSource.vcxproj" /t:Rebuild /p:Configuration=Release /p:Platform=x64 /p:WindowsTargetPlatformVersion=10.0.26100.0
if errorlevel 1 exit /b %errorlevel%
if not exist "%~dp0..\..\public\virtual-camera" mkdir "%~dp0..\..\public\virtual-camera"
copy /y "%~dp0x64\Release\MediaGuyVirtualCamera.exe" "%~dp0..\..\public\virtual-camera\MediaGuyVirtualCamera.exe" >nul
copy /y "%~dp0MediaSource\x64\Release\SimpleMediaSource.dll" "%~dp0..\..\public\virtual-camera\SimpleMediaSource.dll" >nul
