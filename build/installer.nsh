; Graphite was called MyObsidian, and the installer kept its id, so Windows remembers the old install folder
; (…\Programs\MyObsidian, or …\Programs\MyObsidian\Graphite after one later update) and offers it again.
; Before the installer reads that folder: remove such an old copy (the user's data in AppData\Roaming\Graphite
; and the vault are not touched) and forget the folder, so Graphite installs into …\Programs\Graphite.
!macro preInit
!ifndef BUILD_UNINSTALLER ; (building the uninstaller also runs this, on the build computer)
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
!endif
!macroend

; ---------- Where Graphite is installed ----------
; Windows remembers the last install folder and every update goes there again. That broke in three ways:
; - the folder was on a USB stick: once unplugged, an update "installed" to a missing drive and the shortcuts
;   pointed at nothing;
; - any folder with "Graphite" in its name was used as it is, also one with the user's own files, and removing
;   the old version empties its whole folder;
; - installing again by hand ran the old uninstaller without --keep-shortcuts, which unpins Graphite from the
;   taskbar and Start.
; So: only a fixed drive, always a folder of its own named Graphite, only Graphite's own files are ever removed,
; and the old version always goes without touching the shortcuts.
!include "getProcessInfo.nsh"
Var pid
!ifndef BUILD_UNINSTALLER
  Var hadDesktopLink
  Var oldInstallDir
!endif

; Everything the app package puts in its folder (test/installer.cjs compares this with a real build).
!macro removeGraphiteFiles DIR
  RMDir /r "${DIR}\locales"
  RMDir /r "${DIR}\resources"
  Delete "${DIR}\${APP_EXECUTABLE_FILENAME}"
  Delete "${DIR}\LICENSE.electron.txt"
  Delete "${DIR}\LICENSES.chromium.html"
  Delete "${DIR}\chrome_100_percent.pak"
  Delete "${DIR}\chrome_200_percent.pak"
  Delete "${DIR}\d3dcompiler_47.dll"
  Delete "${DIR}\dxcompiler.dll"
  Delete "${DIR}\dxil.dll"
  Delete "${DIR}\electron_wer.dll"
  Delete "${DIR}\ffmpeg.dll"
  Delete "${DIR}\icudtl.dat"
  Delete "${DIR}\libEGL.dll"
  Delete "${DIR}\libGLESv2.dll"
  Delete "${DIR}\resources.pak"
  Delete "${DIR}\snapshot_blob.bin"
  Delete "${DIR}\v8_context_snapshot.bin"
  Delete "${DIR}\vk_swiftshader.dll"
  Delete "${DIR}\vk_swiftshader_icd.json"
  Delete "${DIR}\vulkan-1.dll"
  Delete "${DIR}\uninstallerIcon.ico"
  Delete "${DIR}\${UNINSTALL_FILENAME}"
  RMDir "${DIR}" ; only when nothing else is in it
!macroend

; The uninstaller: Graphite's files only. A program file still in use stops it before anything is removed.
!macro customRemoveFiles
  ClearErrors
  ${If} ${FileExists} "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
    Rename "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "$INSTDIR\${APP_EXECUTABLE_FILENAME}.old"
    ${If} ${Errors}
      Abort "Graphite is still running."
    ${EndIf}
    Rename "$INSTDIR\${APP_EXECUTABLE_FILENAME}.old" "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
  ${EndIf}
  SetOutPath $TEMP
  !insertmacro removeGraphiteFiles "$INSTDIR"
  ClearErrors
!macroend

!macro customHeader
!ifndef BUILD_UNINSTALLER
  ; Correct $INSTDIR (per-user installs). $R9 = 1: say so when a removable drive was chosen.
  Function fixInstallDir
    ${If} $installMode == "all"
      Return
    ${EndIf}
    Push $1
    Push $2
    StrCpy $1 $INSTDIR 3
    System::Call 'kernel32::GetDriveTypeW(w r1) i .r2'
    ${If} $2 != 3 ; DRIVE_FIXED; anything else is a USB stick, a network drive or a drive that is gone
      StrCpy $INSTDIR "$LOCALAPPDATA\Programs\${APP_FILENAME}"
      ${If} $R9 == 1
        MessageBox MB_OK|MB_ICONINFORMATION "$1 不是本机硬盘，拔掉后 Graphite 会打不开，所以改为安装到：$\r$\n$1 is not a built-in drive: Graphite could not open without it, so it will be installed in:$\r$\n$\r$\n$INSTDIR" /SD IDOK
      ${EndIf}
    ${EndIf}
    StrCpy $1 $INSTDIR 1 -1
    ${If} $1 == "\"
      StrCpy $INSTDIR $INSTDIR -1
    ${EndIf}
    ${GetFileName} "$INSTDIR" $1
    ${If} $1 != "${APP_FILENAME}"
      StrCpy $INSTDIR "$INSTDIR\${APP_FILENAME}"
    ${EndIf}
    Pop $2
    Pop $1
  FunctionEnd

  Function fixChosenDir
    StrCpy $R9 1
    Call fixInstallDir
    Abort ; no page of its own
  FunctionEnd

  ; Remove the version Windows has on record, keeping shortcuts and taskbar pins.
  Function removeOldVersion
    ReadRegStr $oldInstallDir HKCU "${INSTALL_REGISTRY_KEY}" InstallLocation
    ${If} $installMode == "all"
    ${OrIf} $oldInstallDir == ""
      Return
    ${EndIf}
    StrCpy $1 $oldInstallDir 3
    System::Call 'kernel32::GetDriveTypeW(w r1) i .r2'
    ${If} $2 == 3
    ${AndIf} ${FileExists} "$oldInstallDir\${APP_EXECUTABLE_FILENAME}"
      ${If} $oldInstallDir != $INSTDIR
        ; The check above looked in the new folder only; close a copy running from the old one.
        System::Call 'kernel32::SetEnvironmentVariableW(w "GRAPHITE_OLD_DIR", w "$oldInstallDir\")'
        nsExec::Exec `"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -C "$$p = Get-Process | ? { $$_.Path -and $$_.Path.StartsWith($$env:GRAPHITE_OLD_DIR, 'CurrentCultureIgnoreCase') }; if ($$p) { $$p | % { [void]$$_.CloseMainWindow() }; Start-Sleep 2; $$p | Stop-Process -Force -ErrorAction SilentlyContinue; Start-Sleep 1 }"`
        Pop $1
      ${EndIf}
      ; Not with its own uninstaller: up to 1.1.103 that one empties the whole folder.
      !insertmacro removeGraphiteFiles "$oldInstallDir"
      ${If} ${FileExists} "$oldInstallDir\${APP_EXECUTABLE_FILENAME}"
        Sleep 1500
        !insertmacro removeGraphiteFiles "$oldInstallDir"
      ${EndIf}
    ${EndIf}
    ; A copy on a removable drive stays there. Either way the installer must not run the old uninstaller now.
    DeleteRegKey HKCU "${UNINSTALL_REGISTRY_KEY}"
    DeleteRegValue HKCU "${INSTALL_REGISTRY_KEY}" KeepShortcuts
    ClearErrors
  FunctionEnd
!endif
!macroend

!macro customInit
  ; The remembered folder, when Graphite is no longer there (moved, or its drive has another letter now).
  ReadRegStr $1 HKCU "${INSTALL_REGISTRY_KEY}" InstallLocation
  ${If} $installMode != "all"
  ${AndIf} $1 != ""
  ${AndIf} $1 == $INSTDIR
  ${AndIfNot} ${FileExists} "$1\${APP_EXECUTABLE_FILENAME}"
    StrCpy $INSTDIR "$LOCALAPPDATA\Programs\${APP_FILENAME}"
  ${EndIf}
  StrCpy $R9 0
  Call fixInstallDir
!macroend

!macro customPageAfterChangeDir
  Page custom fixChosenDir
!macroend

; Runs in the installer (before the old version is removed) and in the uninstaller.
!macro customCheckAppRunning
  !insertmacro IS_POWERSHELL_AVAILABLE
  !insertmacro _CHECK_APP_RUNNING
  !ifndef BUILD_UNINSTALLER
    StrCpy $hadDesktopLink 0
    ${If} ${FileExists} "$newDesktopLink"
    ${OrIf} ${FileExists} "$oldDesktopLink"
      StrCpy $hadDesktopLink 1
    ${EndIf}
    Call removeOldVersion
  !endif
!macroend

; An update keeps the old shortcuts but never recreates one that is missing, and never repoints one that leads
; elsewhere, so after an update Graphite could vanish from Start, or its desktop icon open an old copy. After
; every install: write the Start menu shortcut, and point an existing desktop shortcut at this copy (one you
; deleted stays deleted).
!macro customInstall
  CreateShortCut "$newStartMenuLink" "$appExe" "" "$appExe" 0 "" "" "${APP_DESCRIPTION}"
  ClearErrors
  WinShell::SetLnkAUMI "$newStartMenuLink" "${APP_ID}"
  ; (The installer has just written it again if it was gone; an update leaves a deleted one deleted.)
  ${If} ${isUpdated}
  ${AndIf} $hadDesktopLink == 0
    Delete "$newDesktopLink"
  ${EndIf}
  ${If} ${FileExists} "$newDesktopLink"
    CreateShortCut "$newDesktopLink" "$appExe" "" "$appExe" 0 "" "" "${APP_DESCRIPTION}"
    ClearErrors
    WinShell::SetLnkAUMI "$newDesktopLink" "${APP_ID}"
  ${EndIf}
  ; A taskbar pin has a shortcut of its own: it follows when the folder changed.
  StrCpy $1 "$APPDATA\Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar\${SHORTCUT_NAME}.lnk"
  ${If} ${FileExists} "$1"
    CreateShortCut "$1" "$appExe" "" "$appExe" 0 "" "" "${APP_DESCRIPTION}"
    ClearErrors
    WinShell::SetLnkAUMI "$1" "${APP_ID}"
  ${EndIf}
  System::Call 'Shell32::SHChangeNotify(i 0x8000000, i 0, i 0, i 0)'
!macroend
