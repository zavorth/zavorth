;==========================================================================
; Zavorth Windows Installer — NSIS script
;
; Builds: Zavorth-Setup-<version>.exe
; Installs: Zavorth CLI standalone + Zavorth Desktop Electron
;   - dist-standalone/  (zavorth.exe, zavorth-bundle.cjs, native/, launchers, manifest)
;   - apps/zavorth-desktop/release/Zavorth-win32-x64/ (packaged desktop app)
; Registers: zavorth in system PATH, Start Menu shortcuts, clean uninstaller.
;==========================================================================

; PATH can exceed NSIS's 1024-character default. Raise the per-string limit
; before any NSIS header is included so install/uninstall never truncate it.
!define /redef NSIS_MAX_STRLEN 8192

; "Machine" for the system installer; the user-level acceptance variant
; rewrites this to "User" so it can run without elevation.
!define PATH_SCOPE "Machine"

!include "MUI2.nsh"
!include "LogicLib.nsh"
!include "x64.nsh"
!include "WinVer.nsh"

;----------------------------------------------------------------------------
; Product metadata (filled in by build script at build time)
;----------------------------------------------------------------------------
!define PRODUCT_NAME "Zavorth"
!define PRODUCT_PUBLISHER "Zavorth"
!define PRODUCT_WEB_SITE "https://zavorth.dev"
!define PRODUCT_LICENSE ""
!define INSTALLER_NAME "Zavorth-Setup-${PRODUCT_VERSION}.exe"

;----------------------------------------------------------------------------
; Install directory (default: Program Files\Zavorth)
;----------------------------------------------------------------------------
!define INSTALL_PATH "$PROGRAMFILES64\Zavorth"
!define INSTALL_PATH_REG_KEY "HKLM\Software\Zavorth"
!define INSTALL_PATH_REG_VALUE "InstallDir"

;----------------------------------------------------------------------------
; UI settings
;----------------------------------------------------------------------------
!define MUI_ABORTWARNING
; !define MUI_ICON "${PRODUCT_ICON}"   ; no custom icon yet
; !define MUI_UNICON "${PRODUCT_ICON}" ; no custom icon yet

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "Portuguese"
!insertmacro MUI_LANGUAGE "English"

;----------------------------------------------------------------------------
; Name and output file
;----------------------------------------------------------------------------
Name "${PRODUCT_NAME} ${PRODUCT_VERSION}"
OutFile "..\release\${INSTALLER_NAME}"
InstallDir "$PROGRAMFILES64\Zavorth"
ShowInstDetails show
ShowUninstDetails show

;----------------------------------------------------------------------------
; Request admin rights (needed for Program Files + PATH system)
;----------------------------------------------------------------------------
RequestExecutionLevel admin

;----------------------------------------------------------------------------
; Sections
;----------------------------------------------------------------------------

Section "Zavorth CLI + Desktop" SecMain

  ; Machine-wide install: shortcuts belong to all users, not to the account
  ; that approved the elevation prompt.
  SetShellVarContext all

  ; Create install directory
  SetOutPath "$INSTDIR"

  ; Copy CLI standalone distribution (dist-standalone/)
  ; Source: dist-standalone/
  File /r /x "*.tmp" /x "*.old-*" "..\dist-standalone\*.*"

  ; Copy the packaged Desktop app only when the build script verified that a
  ; runnable Electron executable exists. The portable tree is self-contained:
  ; executable, resources/app, and node-pty beside it.
!ifdef INCLUDE_DESKTOP_PORTABLE
  SetOutPath "$INSTDIR\desktop"
  File /r "..\apps\zavorth-desktop\release\Zavorth-win32-x64\*.*"
  SetOutPath "$INSTDIR"
!endif

  ; Write uninstaller
  WriteUninstaller "$INSTDIR\Uninstall.exe"

  ; Store install dir in registry (for updater / uninstaller)
  WriteRegStr "HKLM" "Software\Zavorth" "${INSTALL_PATH_REG_VALUE}" "$INSTDIR"

  ; Register in Apps & Features so a machine-wide install can be removed from
  ; Settings, not only from the Start Menu shortcut.
  WriteRegStr "HKLM" "Software\Microsoft\Windows\CurrentVersion\Uninstall\Zavorth" "DisplayName" "Zavorth"
  WriteRegStr "HKLM" "Software\Microsoft\Windows\CurrentVersion\Uninstall\Zavorth" "DisplayVersion" "${PRODUCT_VERSION}"
  WriteRegStr "HKLM" "Software\Microsoft\Windows\CurrentVersion\Uninstall\Zavorth" "Publisher" "${PRODUCT_PUBLISHER}"
  WriteRegStr "HKLM" "Software\Microsoft\Windows\CurrentVersion\Uninstall\Zavorth" "InstallLocation" "$INSTDIR"
  WriteRegStr "HKLM" "Software\Microsoft\Windows\CurrentVersion\Uninstall\Zavorth" "UninstallString" "$\"$INSTDIR\Uninstall.exe$\""
  WriteRegStr "HKLM" "Software\Microsoft\Windows\CurrentVersion\Uninstall\Zavorth" "QuietUninstallString" "$\"$INSTDIR\Uninstall.exe$\" /S"
!ifdef INCLUDE_DESKTOP_PORTABLE
  WriteRegStr "HKLM" "Software\Microsoft\Windows\CurrentVersion\Uninstall\Zavorth" "DisplayIcon" "$INSTDIR\desktop\Zavorth Desktop.exe"
!else
  WriteRegStr "HKLM" "Software\Microsoft\Windows\CurrentVersion\Uninstall\Zavorth" "DisplayIcon" "$INSTDIR\zavorth.exe"
!endif
  WriteRegDWORD "HKLM" "Software\Microsoft\Windows\CurrentVersion\Uninstall\Zavorth" "NoModify" 1
  WriteRegDWORD "HKLM" "Software\Microsoft\Windows\CurrentVersion\Uninstall\Zavorth" "NoRepair" 1

  ; Update PATH through a PowerShell helper. NSIS ReadRegStr returns an empty
  ; string for PATH values above its buffer limit, which would overwrite the
  ; whole PATH. The helper preserves long values, avoids duplicates, and also
  ; removes the entry on uninstall.
  SetOutPath "$INSTDIR"
  File "installer-path.ps1"
  nsExec::ExecToLog '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "$INSTDIR\installer-path.ps1" -InstallDir "$INSTDIR" -Scope "${PATH_SCOPE}"'
  Pop $R0
  StrCmp $R0 "0" path_ready
  DetailPrint "PATH update skipped (helper exit $R0)."
  path_ready:

  ; Create Start Menu shortcuts
  CreateDirectory "$SMPROGRAMS\Zavorth"
  CreateShortCut "$SMPROGRAMS\Zavorth\Zavorth CLI.lnk" "$INSTDIR\zavorth.cmd" "" "$INSTDIR\zavorth.exe" 0
!ifdef INCLUDE_DESKTOP_PORTABLE
  CreateShortCut "$SMPROGRAMS\Zavorth\Zavorth Desktop.lnk" "$INSTDIR\desktop\Zavorth Desktop.exe" "" "$INSTDIR\desktop\Zavorth Desktop.exe" 0
!endif
  CreateShortCut "$SMPROGRAMS\Zavorth\Uninstall Zavorth.lnk" "$INSTDIR\Uninstall.exe" "" "$INSTDIR\Uninstall.exe" 0

  ; Create desktop shortcut for Zavorth CLI (optional, user can delete)
  CreateShortCut "$DESKTOP\Zavorth CLI.lnk" "$INSTDIR\zavorth.cmd" "" "$INSTDIR\zavorth.exe" 0

SectionEnd

;----------------------------------------------------------------------------
; Uninstall section
;----------------------------------------------------------------------------

Section "Uninstall"

  ; Shortcuts were created for all users; remove them from the same context.
  SetShellVarContext all

  ; Remove Start Menu shortcuts
  Delete "$SMPROGRAMS\Zavorth\Zavorth CLI.lnk"
  Delete "$SMPROGRAMS\Zavorth\Zavorth Desktop.lnk"
  Delete "$SMPROGRAMS\Zavorth\Uninstall Zavorth.lnk"
  RMDir "$SMPROGRAMS\Zavorth"

  ; Remove desktop shortcut
  Delete "$DESKTOP\Zavorth CLI.lnk"

  ; Remove the install dir from PATH before deleting the helper script.
  nsExec::ExecToLog '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "$INSTDIR\installer-path.ps1" -InstallDir "$INSTDIR" -Scope "${PATH_SCOPE}" -Remove'
  Pop $R0
  StrCmp $R0 "0" path_done
  DetailPrint "PATH removal skipped (helper exit $R0)."
  path_done:

  ; Remove installed files, including the nested Desktop and addon trees
  RMDir /r "$INSTDIR\desktop"
  RMDir /r "$INSTDIR\apps"
  RMDir /r "$INSTDIR\native"
  RMDir /r "$INSTDIR\node_modules"
  Delete "$INSTDIR\*.*"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"

  ; Remove registry entry and the Apps & Features registration
  DeleteRegKey "HKLM" "Software\Microsoft\Windows\CurrentVersion\Uninstall\Zavorth"
  DeleteRegKey "HKLM" "Software\Zavorth"

SectionEnd

;==========================================================================
; Helper macro: append a directory to PATH (user or machine)
;==========================================================================
!macro EnvVarSet VarName DirName Scope
  !insertmacro EnvVarSetInner "${VarName}" "${DirName}" "${Scope}"
!macroend

!macro EnvVarSetInner VarName DirName Scope
  Push $R0
  Push $R1
  Push $R2

  ; Read current PATH
  ${If} $Scope == "MACHINE"
    ReadRegStr $R0 "HKLM\SYSTEM\CurrentControlSet\Control\Session Manager\Environment" "Path"
  ${Else}
    ReadRegStr $R0 "HKCU\Environment" "Path"
  ${EndIf}

  ; Check if already present (case-insensitive compare)
  StrCmp $R0 "" 0 +2
  ${If} $R0 contains "${DirName}"
    Goto Done
  ${EndIf}

  ; Append directory
  StrCmp $R0 "" 0 AddSep
  StrCpy $R1 "${DirName}"
  Goto SetNew
  AddSep:
    StrCpy $R1 "${R0};${DirName}"
  SetNew:

  ${If} $Scope == "MACHINE"
    WriteRegStr "HKLM\SYSTEM\CurrentControlSet\Control\Session Manager\Environment" "Path" "$R1"
    ; Notify system of environment change
    System::Call 'User32::SendMessageTimeout(i 0xFFFF, i 0x001A, i 0, s "Environment", i 0x0002, i 5000, i r0)'
  ${Else}
    WriteRegStr "HKCU\Environment" "Path" "$R1"
    System::Call 'User32::SendMessageTimeout(i 0xFFFF, i 0x001A, i 0, s "Environment", i 0x0002, i 5000, i r0)'
  ${EndIf}

  Done:
  Pop $R2
  Pop $R1
  Pop $R0
!macroend

;==========================================================================
; Sections end
;==========================================================================
