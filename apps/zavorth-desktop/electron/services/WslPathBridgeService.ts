/**
 * Bidirectional path translation between Windows host paths and WSL mount paths.
 * Designed for Electron desktop host bridges with strict boundary validation.
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

export function windowsPathToWslPath(winPath: string): string {
  const normalized = winPath.trim().replace(/\//g, '\\');
  if (normalized.length < 2 || normalized[1] !== ':') {
    return normalized.replace(/\\/g, '/');
  }
  const drive = normalized[0]!.toLowerCase();
  if (drive < 'a' || drive > 'z') {
    return normalized.replace(/\\/g, '/');
  }
  const rest = normalized.slice(2).replace(/\\/g, '/').replace(/^\/+/, '');
  return rest ? `/mnt/${drive}/${rest}` : `/mnt/${drive}`;
}

export function wslPathToWindowsPath(wslPath: string): string {
  const trimmed = wslPath.trim();
  if (!trimmed.startsWith('/mnt/') || trimmed.length < 6) {
    return trimmed;
  }
  const drive = trimmed[5]!;
  const afterDrive = trimmed[6];
  if (
    ((drive >= 'a' && drive <= 'z') || (drive >= 'A' && drive <= 'Z')) &&
    (afterDrive === undefined || afterDrive === '/')
  ) {
    const rest = trimmed.slice(6).replace(/^\/+/, '').replace(/\//g, '\\');
    return rest ? `${drive.toUpperCase()}:\\${rest}` : `${drive.toUpperCase()}:\\`;
  }
  return trimmed;
}

export function isWslMountPath(candidate: string): boolean {
  const trimmed = candidate.trim();
  if (!trimmed.startsWith('/mnt/') || trimmed.length < 6) return false;
  const drive = trimmed[5]!;
  const next = trimmed[6];
  return (
    ((drive >= 'a' && drive <= 'z') || (drive >= 'A' && drive <= 'Z')) &&
    (next === undefined || next === '/')
  );
}

// ---------------------------------------------------------------------------
// Windows-host direction: POSIX paths from a WSL-local backend become paths
// the Windows host can open (drive form for /mnt/<d>, UNC for the rest).
// Eligibility belongs to the backend profile that produced the path: one
// desktop process can hold a local primary and a remote pool backend at the
// same time, so a process-global boolean would bleed between them.
// ---------------------------------------------------------------------------

const WIN_DRIVE_RE = /^([A-Za-z]):[\\/]/;
const WSL_MOUNT_RE = /^\/mnt\/([a-z])(?:\/(.*))?$/i;

let cachedDistro: string | null = null;
let cachedUncBase: string | null = null;

const DEFAULT_WSL_BRIDGE_PROFILE = 'default';
const wslBridgeProfiles = new Map<string, boolean>();
let activeWslBridgeProfile = DEFAULT_WSL_BRIDGE_PROFILE;

function normalizeWslBridgeProfile(profile?: string | null): string {
  return String(profile || '').trim() || DEFAULT_WSL_BRIDGE_PROFILE;
}

/** Select the profile used by callers that cannot pass one explicitly. */
export function setActiveGatewayProfile(profile?: string | null): void {
  activeWslBridgeProfile = normalizeWslBridgeProfile(profile);
}

/** Record whether paths returned by one profile belong to this host's WSL. */
export function setWslBridgeProfileState(profile: string | null, active: boolean): void {
  wslBridgeProfiles.set(normalizeWslBridgeProfile(profile), Boolean(active));
}

/** Backward-compatible toggle: update only the current fallback profile. */
export function setWslBridgeActive(active: boolean): void {
  setWslBridgeProfileState(activeWslBridgeProfile, active);
}

export function isWslBridgeActive(profile?: string | null): boolean {
  const key = profile == null ? activeWslBridgeProfile : normalizeWslBridgeProfile(profile);

  return wslBridgeProfiles.get(key) ?? true;
}

/**
 * Pick the default distro from `wsl.exe -l -q` output. wsl.exe emits
 * UTF-16LE without a BOM unless `WSL_UTF8=1`, so strip NULs defensively.
 * The default distro is the first (`*`-marked, decoration removed by `-q`).
 */
export function parseDefaultDistro(raw: string): string | null {
  return (
    String(raw || '')
      .replace(/\0/g, '')
      .split(/\r?\n/)
      .map((line) => line.replace(/^\*?\s*/, '').trim())
      .find(Boolean) || null
  );
}

type DistroExec = (command: string, args: string[], options: Record<string, unknown>) => string;

/** Default WSL distro name (cached). Falls back to `Ubuntu`. */
export function resolveDefaultWslDistro(
  deps: { exec?: DistroExec; isWindows?: boolean; env?: NodeJS.ProcessEnv } = {},
): string {
  if (cachedDistro) {
    return cachedDistro;
  }

  const isWindows = deps.isWindows ?? process.platform === 'win32';

  if (!isWindows) {
    cachedDistro = 'Ubuntu';
    return cachedDistro;
  }

  try {
    const exec = deps.exec ?? (execFileSync as unknown as DistroExec);
    const out = exec('wsl.exe', ['-l', '-q'], {
      encoding: 'utf8',
      env: { ...(deps.env ?? process.env), WSL_UTF8: '1' },
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 2000,
      windowsHide: true,
    });

    cachedDistro = parseDefaultDistro(String(out)) || 'Ubuntu';
  } catch {
    cachedDistro = 'Ubuntu';
  }

  return cachedDistro;
}

// `\\wsl.localhost\<distro>` (Win11 / Win10 >= 21364) with a `\\wsl$\<distro>`
// fallback for older builds. Probed once; defaults to wsl.localhost. An
// injected existsSync is authoritative for that call and bypasses the cache.
function wslUncBase(distro: string, existsSync: (p: string) => boolean, useCache = true): string {
  if (useCache && cachedUncBase) {
    return cachedUncBase;
  }

  const modern = `\\\\wsl.localhost\\${distro}`;
  const legacy = `\\\\wsl$\\${distro}`;

  try {
    if (!existsSync(modern) && existsSync(legacy)) {
      if (useCache) {
        cachedUncBase = legacy;
      }
      return legacy;
    }
  } catch {
    void 0;
  }

  if (useCache) {
    cachedUncBase = modern;
  }
  return modern;
}

export interface WslAccessibleDeps {
  existsSync?: (p: string) => boolean;
  resolveDistro?: () => string;
}

/**
 * A WSL/POSIX path → a path the Windows host can open: `/mnt/c/...` → `C:\...`
 * (drvfs mount), any other absolute POSIX path → `\\wsl.localhost\<distro>\...`.
 * Non-absolute or already-Windows paths pass through.
 */
export function wslPosixToWindowsAccessible(
  posixPath: string,
  distro?: string,
  deps: WslAccessibleDeps & { resolveDistro?: () => string } = {},
): string {
  const value = String(posixPath || '').trim();
  const normalized = value.replace(/\\/g, '/');

  if (!normalized.startsWith('/')) {
    return value;
  }

  const mount = normalized.match(WSL_MOUNT_RE);

  if (mount) {
    const tail = (mount[2] || '').replace(/\//g, '\\');
    return tail ? `${(mount[1] ?? '').toUpperCase()}:\\${tail}` : `${(mount[1] ?? '').toUpperCase()}:\\`;
  }

  const relative = normalized.replace(/^\/+/, '').replace(/\//g, '\\');
  const resolveDistro = deps.resolveDistro ?? resolveDefaultWslDistro;

  return `${wslUncBase(distro ?? resolveDistro(), deps.existsSync ?? fs.existsSync, deps.existsSync === undefined)}\\${relative}`;
}

/** Native folder dialog `defaultPath`: open a WSL cwd in the Windows picker. */
export function resolvePickerDefaultPath(
  defaultPath: string | undefined,
  distro?: string,
  profile?: string | null,
  deps: WslAccessibleDeps = {},
): string | undefined {
  if (!defaultPath) {
    return undefined;
  }

  // Remote-gateway POSIX paths belong to a host the Windows desktop cannot
  // open locally — no-op the bridge so the native dialog gets the raw path
  // instead of triggering a wsl.exe spawn / install prompt.
  if (!isWslBridgeActive(profile)) {
    return defaultPath;
  }

  const value = String(defaultPath).trim();

  return value.startsWith('/') && !WIN_DRIVE_RE.test(value) ? wslPosixToWindowsAccessible(value, distro, deps) : defaultPath;
}

/** fs read path: on Windows, make a WSL cwd readable via its UNC / drive form. */
export function resolveLocalReadPath(
  dirPath: string,
  distro?: string,
  profile?: string | null,
  deps: WslAccessibleDeps = {},
): string {
  const value = String(dirPath || '').trim();

  if (!isWslBridgeActive(profile)) {
    return value;
  }

  return process.platform === 'win32' && value.startsWith('/') && !WIN_DRIVE_RE.test(value)
    ? wslPosixToWindowsAccessible(value, distro, deps)
    : value;
}
