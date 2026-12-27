!macro customInstall
  SetRegView 64
  DeleteRegKey HKLM "SOFTWARE\Classes\CLSID\{9812588D-5CE9-4E4C-ABC1-049138D10DCE}"
!macroend

!macro customUnInstall
  SetRegView 64
  DeleteRegKey HKLM "SOFTWARE\Classes\CLSID\{9812588D-5CE9-4E4C-ABC1-049138D10DCE}"
!macroend
