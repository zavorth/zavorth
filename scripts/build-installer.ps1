#!/usr/bin/env pwsh

<#
.SYNOPSIS
    Builds the Zavorth Windows installer.

.DESCRIPTION
    Produces a distributable Windows installer for Zavorth CLI + Desktop.

    Priority 1: NSIS (.nsi) -> makensis.exe -> Zavorth-Setup-<version>.exe
    Priority 2: Fallback zip portável (sem makensis) -> Zavorth-Portable-<version>.zip

    The installer packages:
      - dist-standalone/   (CLI standalone: zavorth.exe, bundle, native/, launchers, manifest)
      - apps/zavorth-desktop/release/Zavorth-win32-x64/  (packaged Electron desktop app, if built)

.EXAMPLE
    pwsh scripts/build-installer.ps1
        Builds installer using makensis if available; otherwise zip fallback.

.EXAMPLE
    pwsh scripts/build-installer.ps1 --no-desktop
        Builds CLI-only installer (skips desktop even if present).

.PARAMETER NoDesktop
    Skip bundling the Electron desktop app (CLI-only installer).

.PARAMETER Version
    Override version (default: reads from package.json).

.PARAMETER OutputDir
    Output directory for the installer artifact (default: ./release).
#>
[CmdletBinding()]
param(
    [switch]$NoDesktop,
    [string]$Version,
    [string]$OutputDir = "release"
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$script:projectRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$script:distStandalone = Join-Path $script:projectRoot "dist-standalone"
$script:desktopDist = Join-Path $script:projectRoot "apps\zavorth-desktop\dist"
$script:desktopPackageDir = Join-Path $script:projectRoot "apps\zavorth-desktop\release\Zavorth-win32-x64"
$script:releaseDir = Join-Path $script:projectRoot $OutputDir

function Write-Info([string]$msg) { Write-Host "[build-installer] $msg" -ForegroundColor Cyan }
function Write-Ok([string]$msg)  { Write-Host "[build-installer] ✅ $msg" -ForegroundColor Green }
function Write-Err([string]$msg) { Write-Host "[build-installer] ❌ $msg" -ForegroundColor Red }
function Write-Warn([string]$msg) { Write-Host "[build-installer] ⚠️  $msg" -ForegroundColor Yellow }

#----------------------------------------------------------------------------
# Resolve version
#----------------------------------------------------------------------------
if (-not $Version) {
    $pkg = Get-Content (Join-Path $script:projectRoot "package.json") -Raw | ConvertFrom-Json
    $Version = $pkg.version
}
Write-Info "Zavorth version: $Version"

#----------------------------------------------------------------------------
# Preflight checks
#----------------------------------------------------------------------------
if (-not (Test-Path $script:distStandalone)) {
    Write-Err "dist-standalone/ not found. Run `npm run build:dist` first."
    exit 1
}
if (-not (Test-Path (Join-Path $script:distStandalone "zavorth.exe"))) {
    Write-Err "dist-standalone/zavorth.exe not found. Incomplete standalone build."
    exit 1
}

$desktopPackaged = $false
if (-not $NoDesktop) {
    $desktopPackage = Join-Path $script:desktopPackageDir "Zavorth Desktop.exe"
    if (Test-Path $desktopPackage) {
        $desktopPackaged = $true
        Write-Ok "Packaged Desktop app found: $desktopPackage"
    } elseif (Test-Path $script:desktopDist) {
        Write-Warn "Desktop renderer found at $script:desktopDist, but no packaged executable (Zavorth Desktop.exe). Run apps/zavorth-desktop/scripts/package-desktop.mjs first. Installer will be CLI-only."
    } else {
        Write-Warn "Desktop build not found at $script:desktopDist. Installer will be CLI-only."
    }
}

#----------------------------------------------------------------------------
# Prepare output directory
#----------------------------------------------------------------------------
if (-not (Test-Path $script:releaseDir)) {
    New-Item -ItemType Directory -Path $script:releaseDir | Out-Null
}

#----------------------------------------------------------------------------
# Check for makensis (NSIS compiler)
#----------------------------------------------------------------------------
$makensis = Get-Command "makensis" -ErrorAction SilentlyContinue
if (-not $makensis) {
    $makensisCandidates = @(
        "C:\Program Files (x86)\NSIS\makensis.exe",
        "C:\Program Files\NSIS\makensis.exe",
        "C:\Program Files (x86)\NSIS\makensis"
    )
    foreach ($c in $makensisCandidates) {
        if (Test-Path $c) { $makensis = $c; break }
    }
}

if ($makensis) {
    Write-Ok "NSIS compiler found: $makensis"
} else {
    Write-Warn "makensis not found. Will produce zip portable fallback."
}

#----------------------------------------------------------------------------
# Build NSIS installer
#----------------------------------------------------------------------------
function Build-NsisInstaller {
    param([string]$MakensisPath)

    $nsiFile = Join-Path $script:projectRoot "scripts\build-installer.nsi"
    $outExe = Join-Path $script:releaseDir "Zavorth-Setup-$Version.exe"

    # Build defines to inject into NSIS (flat argument list for Start-Process)
    $defines = @(
        "/DPRODUCT_VERSION=$Version"
    )
    if ($desktopPackaged) {
        $defines += "/DINCLUDE_DESKTOP=1"
    }

    # Quote paths that contain spaces so NSIS receives them as a single argument
    $quotedNsiFile = "`"$nsiFile`""

    $args = $defines + @($quotedNsiFile)

    Write-Info "Running makensis to build NSIS installer..."
    $process = Start-Process -FilePath $MakensisPath -ArgumentList $args -Wait -NoNewWindow -PassThru

    if ($process.ExitCode -ne 0) {
        Write-Err "makensis failed with exit code $($process.ExitCode)"
        return $false
    }

    if (Test-Path $outExe) {
        Write-Ok "NSIS installer created: $outExe"
        return $true
    } else {
        Write-Err "makensis ran but output not found: $outExe"
        return $false
    }
}

#----------------------------------------------------------------------------
# Build zip portable fallback
#----------------------------------------------------------------------------
function Build-ZipPortable {
    $zipName = "Zavorth-Portable-$Version.zip"
    $zipPath = Join-Path $script:releaseDir $zipName

    Write-Info "Creating portable zip: $zipPath"

    $items = @()
    $items += Get-ChildItem $script:distStandalone -Recurse | ForEach-Object {
        # Archive path relative to dist-standalone
        $rel = $_.FullName.Substring($script:distStandalone.Length).TrimStart("\")
        @{ Source = $_.FullName; Dest = "Zavorth-Portable\$rel" }
    }

    if ($desktopPackaged) {
        $items += Get-ChildItem $script:desktopPackageDir -Recurse | ForEach-Object {
            $rel = $_.FullName.Substring($script:desktopPackageDir.Length).TrimStart("\")
            @{ Source = $_.FullName; Dest = "Zavorth-Portable\desktop\$rel" }
        }
    }

    # Compress-Archive doesn't support arbitrary source/dest mapping easily;
    # we stage into a temp folder then zip.
    $stageDir = Join-Path $env:TEMP "zavorth-installer-stage-$Version"
    if (Test-Path $stageDir) { Remove-Item -Recurse -Force $stageDir }
    New-Item -ItemType Directory -Path $stageDir | Out-Null

    $cliStage = Join-Path $stageDir "Zavorth-Portable"
    New-Item -ItemType Directory -Path $cliStage | Out-Null

    Copy-Item -Path (Join-Path $script:distStandalone "*") -Destination $cliStage -Recurse -Force

    if ($desktopPackaged) {
        $desktopStage = Join-Path $cliStage "desktop"
        New-Item -ItemType Directory -Path $desktopStage | Out-Null
        Copy-Item -Path (Join-Path $script:desktopPackageDir "*") -Destination $desktopStage -Recurse -Force
    }

    # Create a portable launcher .cmd
    $portableCmd = @"
@echo off
setlocal enabledelayedexpansion
set "SCRIPT_DIR=%~dp0"
set "NATIVE_DIR=%SCRIPT_DIR%\native"
set "MODULES_DIR=%SCRIPT_DIR%\node_modules"
set "DIST_SRC=%SCRIPT_DIR%"

if not defined ZAVORTH_HOME (
    set "ZAVORTH_HOME=%USERPROFILE%\.zavorth"
)

set "NODE_PATH=%SCRIPT_DIR%;%NATIVE_DIR%;%MODULES_DIR%;%DIST_SRC%;%NODE_PATH%"

if exist "%SCRIPT_DIR%\zavorth.exe" (
    "%SCRIPT_DIR%\zavorth.exe" "%SCRIPT_DIR%\zavorth-bundle.cjs" %*
) else (
    node "%SCRIPT_DIR%\zavorth-bundle.cjs" %*
)
"@
    Set-Content -Path (Join-Path $cliStage "zavorth-portable.cmd") -Value $portableCmd -Encoding UTF8

    # Zip it
    Compress-Archive -Path $cliStage -DestinationPath $zipPath -Force

    # Cleanup stage
    Remove-Item -Recurse -Force $stageDir

    Write-Ok "Portable zip created: $zipPath"
    Write-Warn "Portable zip: extract anywhere, run zavorth-portable.cmd. PATH and Start Menu shortcuts NOT set automatically."
    return $true
}

#----------------------------------------------------------------------------
# Main
#----------------------------------------------------------------------------
Write-Info "Building Zavorth Windows installer..."

$result = $false

if ($makensis) {
    $result = Build-NsisInstaller -MakensisPath $makensis
    if (-not $result) {
        Write-Err "NSIS build failed. Refusing to fall back to a portable zip when the NSIS compiler is available."
        exit 1
    }
} else {
    Write-Warn "NSIS compiler unavailable. Falling back to portable zip."
    $result = Build-ZipPortable
}

if ($result) {
    Write-Ok "Installer build complete."
    exit 0
} else {
    Write-Err "Installer build failed."
    exit 1
}
