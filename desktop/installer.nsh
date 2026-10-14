!macro customInstall
  CopyFiles /SILENT "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "$INSTDIR\Sorna Manager.exe"
  IfFileExists "$INSTDIR\Sorna Manager.exe" +3 0
    MessageBox MB_ICONSTOP "The Windows management app could not be installed."
    Abort
  CreateShortCut "$DESKTOP\Sorna Manager.lnk" "$INSTDIR\Sorna Manager.exe"
  CreateShortCut "$SMPROGRAMS\Sorna Manager.lnk" "$INSTDIR\Sorna Manager.exe"
!macroend

!macro customUnInstall
  Delete "$DESKTOP\Sorna Manager.lnk"
  Delete "$SMPROGRAMS\Sorna Manager.lnk"
!macroend
