/**
 * Shared helper for opting Windows child processes (spawn/execFileSync) into
 * a hidden console. Windows shows a visible console window per child by
 * default; every desktop-launched helper needs `windowsHide: true` so the
 * user never sees consoles flashing on screen.
 */

import type { ExecFileSyncOptionsWithStringEncoding } from 'node:child_process';

/**
 * Merge `windowsHide: true` into `options` when running on Windows, unless
 * the caller already specified a `windowsHide` value (preserved as-is,
 * including an explicit `false`). No-op on non-Windows platforms.
 */
export function hiddenWindowsChildOptions<T extends object>(
  options: T = {} as T,
  isWindows: boolean = process.platform === 'win32',
): T & ExecFileSyncOptionsWithStringEncoding {
  if (!isWindows || Object.prototype.hasOwnProperty.call(options, 'windowsHide')) {
    return options as T & ExecFileSyncOptionsWithStringEncoding;
  }

  return { ...options, windowsHide: true } as T & ExecFileSyncOptionsWithStringEncoding;
}
