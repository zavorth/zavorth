param(
    [Parameter(Mandatory = $true)][string]$InstallDir,
    [ValidateSet('Machine', 'User')][string]$Scope = 'Machine',
    [switch]$Remove
)

$ErrorActionPreference = 'Stop'

$target = $InstallDir.TrimEnd('\')
if ($Scope -eq 'Machine') {
    $root = [Microsoft.Win32.Registry]::LocalMachine
    $keyPath = 'SYSTEM\CurrentControlSet\Control\Session Manager\Environment'
    $defaultKind = [Microsoft.Win32.RegistryValueKind]::ExpandString
} else {
    $root = [Microsoft.Win32.Registry]::CurrentUser
    $keyPath = 'Environment'
    $defaultKind = [Microsoft.Win32.RegistryValueKind]::String
}

$key = $root.OpenSubKey($keyPath, $true)
if (-not $key) {
    throw "Environment key not found: $keyPath"
}

try {
    $current = [string]$key.GetValue('Path', '', [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)
    try {
        $kind = $key.GetValueKind('Path')
    } catch {
        $kind = $defaultKind
    }

    $entries = @($current -split ';' | Where-Object { $_ -ne '' })
    $present = @($entries | Where-Object { $_.TrimEnd('\') -ieq $target }).Count -gt 0

    if ($Remove) {
        if (-not $present) {
            return 0
        }
        $entries = @($entries | Where-Object { $_.TrimEnd('\') -ine $target })
    } else {
        if ($present) {
            return 0
        }
        $entries += $target
    }

    $newValue = $entries -join ';'
    if ($newValue -eq '') {
        $key.DeleteValue('Path', $false)
    } else {
        $key.SetValue('Path', $newValue, $kind)
    }
} finally {
    $key.Close()
}

# Notify running applications that the environment changed. Failure here is
# non-fatal: new terminals still receive the updated value.
try {
    $signature = @'
using System;
using System.Runtime.InteropServices;
public static class ZavorthEnvBroadcast {
    [DllImport("user32.dll", SetLastError = true, CharSet = CharSet.Auto)]
    public static extern IntPtr SendMessageTimeout(
        IntPtr hWnd, uint Msg, UIntPtr wParam, string lParam,
        uint fuFlags, uint uTimeout, out UIntPtr lpdwResult);
}
'@
    Add-Type -TypeDefinition $signature -ErrorAction Stop
    $result = [UIntPtr]::Zero
    [ZavorthEnvBroadcast]::SendMessageTimeout(
        [IntPtr]0xffff, 0x001A, [UIntPtr]::Zero, 'Environment', 2, 5000, [ref]$result) | Out-Null
} catch {
    # Environment broadcast is best-effort.
}

exit 0
