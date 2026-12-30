Unicode true
RequestExecutionLevel user
!include "MUI2.nsh"
!include "x64.nsh"
!include "..\target\payload.nsh"
!define KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\MediaGuyDesktop"
!define WV "Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"
Name "MediaGuy"
OutFile "..\MediaGuy-Setup-${VERSION}-x64.exe"
InstallDir "$LOCALAPPDATA\Programs\MediaGuyDesktop"
InstallDirRegKey HKCU "${KEY}" "InstallLocation"
SetCompressor zlib
SetDatablockOptimize off
ShowInstDetails nevershow
ShowUninstDetails nevershow
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "MediaGuy"
VIAddVersionKey "CompanyName" "Positive Developer"
VIAddVersionKey "FileDescription" "MediaGuy Setup"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "Positive Developer"
!define MUI_ICON "..\..\AppIcon\windows\icon.ico"
!define MUI_UNICON "..\..\AppIcon\windows\icon.ico"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "Install MediaGuy ${VERSION}"
!define MUI_WELCOMEPAGE_TEXT "Setup will install MediaGuy for your Windows account and add shortcuts to the Start menu and desktop.$\r$\n$\r$\nClose MediaGuy before continuing. If Microsoft Edge WebView2 is missing, Setup will install it using your internet connection.$\r$\n$\r$\nLive speech transcription also requires Google Chrome."
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\MediaGuy.exe"
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

!macro CheckClosed
  IfFileExists "$INSTDIR\MediaGuy.exe" 0 cleared
  System::Call 'kernel32::CreateFileW(w "$INSTDIR\MediaGuy.exe", i 0x40000000, i 0, p 0, i 3, i 0, p 0) p.r0'
  ${If} $0 == -1
    MessageBox MB_ICONSTOP|MB_OK "Close MediaGuy and try again." /SD IDOK
    SetErrorLevel 32
    Abort
  ${EndIf}
  System::Call 'kernel32::CloseHandle(p r0)'
  cleared:
!macroend

Function .onInit
  ${Unless} ${RunningX64}
    MessageBox MB_ICONSTOP|MB_OK "MediaGuy requires 64-bit Windows." /SD IDOK
    SetErrorLevel 1633
    Abort
  ${EndUnless}
  !insertmacro CheckClosed
FunctionEnd
Function un.onInit
  !insertmacro CheckClosed
FunctionEnd

Function CheckWebView
  SetRegView 32
  ReadRegStr $1 HKLM "${WV}" "pv"
  ${If} $1 == ""
  ${OrIf} $1 == "0.0.0.0"
    ReadRegStr $1 HKCU "${WV}" "pv"
  ${EndIf}
FunctionEnd

Section "MediaGuy"
  SetShellVarContext current
  Call CheckWebView
  ${If} $1 == ""
  ${OrIf} $1 == "0.0.0.0"
    InitPluginsDir
    File "/oname=$PLUGINSDIR\WebView2Setup.exe" "..\target\MicrosoftEdgeWebview2Setup.exe"
    DetailPrint "Installing Microsoft Edge WebView2 Runtime..."
    ExecWait '"$PLUGINSDIR\WebView2Setup.exe" /silent /install' $0
    Call CheckWebView
    ${If} $1 == ""
    ${OrIf} $1 == "0.0.0.0"
      MessageBox MB_ICONSTOP|MB_OK "WebView2 installation failed. Check your internet connection, install the Microsoft Edge WebView2 Runtime, and run Setup again." /SD IDOK
      SetErrorLevel 1603
      Abort
    ${EndIf}
  ${EndIf}
  SetOutPath "$INSTDIR"
  SetOverwrite on
  File /r "${PAYLOAD}\*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$SMPROGRAMS\MediaGuy.lnk" "$INSTDIR\MediaGuy.exe"
  CreateShortcut "$DESKTOP\MediaGuy.lnk" "$INSTDIR\MediaGuy.exe"
  WriteRegStr HKCU "${KEY}" "DisplayName" "MediaGuy"
  WriteRegStr HKCU "${KEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${KEY}" "DisplayIcon" "$INSTDIR\MediaGuy.exe"
  WriteRegStr HKCU "${KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${KEY}" "Publisher" "Positive Developer"
  WriteRegStr HKCU "${KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "${KEY}" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
  WriteRegDWORD HKCU "${KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${KEY}" "NoRepair" 1
  WriteRegDWORD HKCU "${KEY}" "EstimatedSize" ${SIZE}
SectionEnd

Section "Uninstall"
  SetShellVarContext current
  !include "..\target\uninstall-files.nsh"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  ReadRegStr $0 HKCU "${KEY}" "InstallLocation"
  ${If} $0 == "$INSTDIR"
    Delete "$SMPROGRAMS\MediaGuy.lnk"
    Delete "$DESKTOP\MediaGuy.lnk"
    DeleteRegKey HKCU "${KEY}"
  ${EndIf}
SectionEnd
