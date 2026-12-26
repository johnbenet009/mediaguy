!macro customInstall
  SetRegView 64
  WriteRegStr HKLM "SOFTWARE\Classes\CLSID\{9812588D-5CE9-4E4C-ABC1-049138D10DCE}" "" "MediaGuy Virtual Camera Source"
  WriteRegExpandStr HKLM "SOFTWARE\Classes\CLSID\{9812588D-5CE9-4E4C-ABC1-049138D10DCE}\InprocServer32" "" "$INSTDIR\resources\app\public\virtual-camera\SimpleMediaSource.dll"
  WriteRegStr HKLM "SOFTWARE\Classes\CLSID\{9812588D-5CE9-4E4C-ABC1-049138D10DCE}\InprocServer32" "ThreadingModel" "Both"
!macroend

!macro customUnInstall
  SetRegView 64
  DeleteRegKey HKLM "SOFTWARE\Classes\CLSID\{9812588D-5CE9-4E4C-ABC1-049138D10DCE}"
!macroend
