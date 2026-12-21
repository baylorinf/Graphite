; Graphite was called MyObsidian, and the installer kept its id, so Windows remembers the old install folder
; (…\Programs\MyObsidian, or …\Programs\MyObsidian\Graphite after one later update) and offers it again.
; Before the installer reads that folder: remove such an old copy (the user's data in AppData\Roaming\Graphite
; and the vault are not touched) and forget the folder, so Graphite installs into …\Programs\Graphite.
!macro preInit
  ReadRegStr $0 HKCU "${INSTALL_REGISTRY_KEY}" InstallLocation
  StrCpy $1 "$LOCALAPPDATA\Programs\MyObsidian"
  ${If} $0 == $1
  ${OrIf} $0 == "$1\Graphite"
    ${If} ${FileExists} "$0\Uninstall Graphite.exe"
      ExecWait '"$0\Uninstall Graphite.exe" /S /KEEP_APP_DATA _?=$0'
    ${ElseIf} ${FileExists} "$0\Uninstall MyObsidian.exe"
      ExecWait '"$0\Uninstall MyObsidian.exe" /S /KEEP_APP_DATA _?=$0'
    ${EndIf}
    ; The old uninstaller may still hold its folder for a moment.
    StrCpy $2 0
    ${Do}
      RMDir /r "$0"
      RMDir "$1"
      ${IfNot} ${FileExists} "$0\*.*"
        ${Break}
      ${EndIf}
      Sleep 300
      IntOp $2 $2 + 1
    ${LoopUntil} $2 >= 10
    DeleteRegValue HKCU "${INSTALL_REGISTRY_KEY}" InstallLocation
  ${EndIf}
!macroend

; An update keeps the old shortcuts but never recreates one that is missing, and never repoints one that leads
; elsewhere, so after an update Graphite could vanish from Start, or its desktop icon open an old copy. After
; every install: write the Start menu shortcut, and point an existing desktop shortcut at this copy (one you
; deleted stays deleted).
!macro customInstall
  CreateShortCut "$newStartMenuLink" "$appExe" "" "$appExe" 0 "" "" "${APP_DESCRIPTION}"
  ClearErrors
  WinShell::SetLnkAUMI "$newStartMenuLink" "${APP_ID}"
  ${If} ${FileExists} "$newDesktopLink"
    CreateShortCut "$newDesktopLink" "$appExe" "" "$appExe" 0 "" "" "${APP_DESCRIPTION}"
    ClearErrors
    WinShell::SetLnkAUMI "$newDesktopLink" "${APP_ID}"
  ${EndIf}
  System::Call 'Shell32::SHChangeNotify(i 0x8000000, i 0, i 0, i 0)'
!macroend
