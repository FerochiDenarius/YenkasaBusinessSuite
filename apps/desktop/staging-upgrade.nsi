; This installer overlays application binaries in the registered installation.
; It never runs the previous uninstaller or opens the application's profile.
Unicode true
Name "Yenkasa Business Suite Staging Upgrade"
OutFile "${OUTPUT_FILE}"
RequestExecutionLevel admin
InstallDir "$PROGRAMFILES64\YenkasaBusinessSuite"
SetCompressor zlib

!include "LogicLib.nsh"
Var Step
Var LogPath
Var LogHandle
Var OldDisplayName
Var MoveError
Var PreviousDir
Var UpgradeMutex

Function LogStep
  DetailPrint "$Step"
  ClearErrors
  FileOpen $LogHandle "$LogPath" a
  IfErrors logDone
  FileSeek $LogHandle 0 END
  FileWrite $LogHandle "$Step$\r$\n"
  FileClose $LogHandle
  logDone:
FunctionEnd

!macro Log MESSAGE
  StrCpy $Step "${MESSAGE}"
  Call LogStep
!macroend

; Report the Windows error code before any cleanup changes it.
!macro Move SOURCE DESTINATION FAILED
  System::Call 'kernel32::MoveFileExW(w "${SOURCE}", w "${DESTINATION}", i 8)i.r8 ?e'
  Pop $MoveError
  StrCmp $8 0 ${FAILED}
!macroend
!define APP_KEY "Software\69847e6f-d196-5259-bd91-d9ba44f08f9b"
!define UNINSTALL_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\69847e6f-d196-5259-bd91-d9ba44f08f9b"

Function .onInit
  ; Keep the mutex handle open until the installer process exits.
  System::Call 'kernel32::CreateMutexW(p 0, i 0, w "Global\YenkasaBusinessSuiteStagingUpgrade")p.r7 ?e'
  Pop $9
  StrCpy $UpgradeMutex $7
  ${If} $UpgradeMutex == 0
  ${OrIf} $9 == 183
    MessageBox MB_ICONSTOP "Another Business Suite installer is running, or Windows denied the installer lock." /SD IDOK
    SetErrorLevel 3
    Abort
  ${EndIf}
  SetRegView 64
  ReadRegStr $0 HKLM "${APP_KEY}" "InstallLocation"
  ReadRegStr $1 HKLM "${UNINSTALL_KEY}" "DisplayVersion"
  ${If} $1 != "${REQUIRED_VERSION}"
  ${OrIf} $0 == ""
    SetRegView 32
    ReadRegStr $0 HKLM "${APP_KEY}" "InstallLocation"
    ReadRegStr $1 HKLM "${UNINSTALL_KEY}" "DisplayVersion"
  ${EndIf}
  ${If} $1 != "${REQUIRED_VERSION}"
  ${OrIf} $0 == ""
    MessageBox MB_ICONSTOP "This upgrade requires a registered machine-wide Yenkasa Business Suite ${REQUIRED_VERSION} installation." /SD IDOK
    SetErrorLevel 2
    Abort
  ${EndIf}
  StrCpy $INSTDIR $0
  GetFullPathName $4 "$INSTDIR\.."
  StrCpy $LogPath "$4\yenkasa-staging-upgrade.log"
  ReadRegStr $OldDisplayName HKLM "${UNINSTALL_KEY}" "DisplayName"
  StrCpy $PreviousDir "$INSTDIR.yenkasa-previous-${REQUIRED_VERSION}"
  ${If} ${FileExists} "$PreviousDir\YenkasaBusinessSuite.exe"
    ${IfNot} ${FileExists} "$INSTDIR\."
      !insertmacro Log "Recover the previous installation after an interrupted directory move"
      !insertmacro Move "$PreviousDir" "$INSTDIR" initRecoveryFailed
    ${Else}
      !insertmacro Log "An earlier transaction left both the live and previous installations. Reconcile them before retrying."
      MessageBox MB_ICONSTOP "$Step See $LogPath." /SD IDOK
      SetErrorLevel 5
      Abort
    ${EndIf}
  ${EndIf}
  ${IfNot} ${FileExists} "$INSTDIR\YenkasaBusinessSuite.exe"
    SetErrorLevel 2
    Abort
  ${EndIf}
  Return
  initRecoveryFailed:
    !insertmacro Log "Interrupted-install recovery failed (Windows error $MoveError). Previous files: $PreviousDir"
    MessageBox MB_ICONSTOP "$Step. See $LogPath." /SD IDOK
    SetErrorLevel 5
    Abort
FunctionEnd

Section
  !insertmacro Log "Begin ${REQUIRED_VERSION} to ${RELEASE_VERSION} for $INSTDIR"
  InitPluginsDir
  File "/oname=$PLUGINSDIR\wait-owned.ps1" "${__FILEDIR__}\staging-wait-owned.ps1"
  !insertmacro Log "Wait for processes running from the registered installation"
  Call WaitOwned
  StrCmp $6 0 0 blocked

  !insertmacro Log "Allocate same-volume transaction directory"
  ClearErrors
  GetTempFileName $5 "$4"
  IfErrors installFailed
  Delete "$5"
  IfErrors installFailed
  CreateDirectory "$5\new"
  IfErrors installFailed
  !insertmacro Log "Copy current binaries to $5\new"
  ClearErrors
  ExecWait '"$SYSDIR\robocopy.exe" "$INSTDIR" "$5\new" /E /XJ /R:1 /W:1 /NFL /NDL /NJH /NJS /NP' $6
  IfErrors copyFailed
  IntCmp $6 8 copyFailed 0 copyFailed
  !insertmacro Log "Overlay the new packaged files in $5\new"
  ClearErrors
  SetOutPath "$5\new"
  IfErrors prepareFailed
  File /r "${PAYLOAD_DIR}\*"
  IfErrors prepareFailed
  SetOutPath "$PLUGINSDIR"
  !insertmacro Log "Recheck running processes before changing the live directory"
  Call WaitOwned
  StrCmp $6 0 0 processRecheckFailed
  !insertmacro Log "Move live binaries to $PreviousDir"
  !insertmacro Move "$INSTDIR" "$PreviousDir" moveOriginalFailed
  !insertmacro Log "Move staged binaries into $INSTDIR"
  !insertmacro Move "$5\new" "$INSTDIR" moveNewFailed
  !insertmacro Log "Write uninstall registry DisplayVersion"
  ClearErrors
  WriteRegStr HKLM "${UNINSTALL_KEY}" "DisplayVersion" "${RELEASE_VERSION}"
  IfErrors restoreRegistry
  !insertmacro Log "Write uninstall registry DisplayName"
  ClearErrors
  WriteRegStr HKLM "${UNINSTALL_KEY}" "DisplayName" "YenkasaBusinessSuite ${RELEASE_VERSION}"
  IfErrors restoreRegistry
  !insertmacro Log "Upgrade committed. Previous binaries retained at $PreviousDir"
  SetErrorLevel 0
  Goto done

  blocked:
    !insertmacro Log "Process check failed or timed out (exit $6)"
    MessageBox MB_ICONSTOP "$Step. See $LogPath." /SD IDOK
    SetErrorLevel 3
    Abort
  processRecheckFailed:
    !insertmacro Log "Process recheck failed or timed out (exit $6)"
    Goto prepareFailed
  copyFailed:
    !insertmacro Log "Copying current binaries failed (Robocopy status $6)"
    Goto prepareFailed
  moveOriginalFailed:
    !insertmacro Log "Moving the live directory failed (Windows error $MoveError)"
    Goto prepareFailed
  moveNewFailed:
    !insertmacro Log "Moving staged binaries into place failed (Windows error $MoveError)"
    Goto restorePrevious
  restoreRegistry:
    !insertmacro Log "Registry update failed: $Step"
    !insertmacro Move "$INSTDIR" "$5\new" recoveryRequired
    ClearErrors
    WriteRegStr HKLM "${UNINSTALL_KEY}" "DisplayVersion" "${REQUIRED_VERSION}"
    IfErrors registryRecoveryFailed
    WriteRegStr HKLM "${UNINSTALL_KEY}" "DisplayName" "$OldDisplayName"
    IfErrors registryRecoveryFailed
  restorePrevious:
    !insertmacro Move "$PreviousDir" "$INSTDIR" recoveryRequired
    DetailPrint "Previous binaries restored."
    Goto prepareFailed
  registryRecoveryFailed:
    !insertmacro Log "Restoring uninstall registry values failed; restoring previous application files"
    !insertmacro Move "$PreviousDir" "$INSTDIR" recoveryRequired
    MessageBox MB_ICONSTOP "$Step. See $LogPath." /SD IDOK
    SetErrorLevel 5
    Abort
  prepareFailed:
    SetOutPath "$PLUGINSDIR"
    RMDir /r "$5\new"
    RMDir "$5"
  installFailed:
    MessageBox MB_ICONSTOP "Upgrade failed during: $Step. See $LogPath." /SD IDOK
    SetErrorLevel 4
    Abort
  recoveryRequired:
    !insertmacro Log "Automatic file recovery failed (Windows error $MoveError). Check $PreviousDir before relaunching."
    MessageBox MB_ICONSTOP "$Step. See $LogPath." /SD IDOK
    SetErrorLevel 5
    Abort
  done:
SectionEnd

Function WaitOwned
  StrCpy $6 -1
  ; NSIS is 32-bit; use native PowerShell to inspect x64 processes.
  StrCpy $7 "$WINDIR\Sysnative"
  IfFileExists "$7\WindowsPowerShell\v1.0\powershell.exe" +2 0
    StrCpy $7 "$SYSDIR"
  nsExec::ExecToLog '"$7\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$PLUGINSDIR\wait-owned.ps1" -InstallRoot "$INSTDIR" -LogPath "$LogPath"'
  Pop $6
  DetailPrint "Owned process check exit: $6"
FunctionEnd
