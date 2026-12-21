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
