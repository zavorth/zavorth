/**
 * Pure cross-platform utilities for SSH target validation, POSIX shell
 * argument quoting, and Windows <-> WSL2 path translation.
 * Zero Electron/Desktop imports; safe for async backend execution environments.
 */

const VALID_SSH_HOST = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,252}$/;
const VALID_SSH_USER = /^[a-zA-Z0-9._-]{1,64}$/;

export interface ValidatedSshTarget {
  readonly user: string;
  readonly host: string;
  readonly port: number;
}

export function validateSshTarget(input: {
  readonly user: string;
  readonly host: string;
  readonly port?: number;
}): ValidatedSshTarget {
  const user = String(input.user ?? '').trim();
  const host = String(input.host ?? '').trim();
  const port = input.port ?? 22;

  if (!VALID_SSH_USER.test(user) || user.startsWith('-')) {
    throw new Error(`Invalid SSH user "${user}".`);
  }
  if (!VALID_SSH_HOST.test(host) || host.startsWith('-')) {
    throw new Error(`Invalid SSH host "${host}".`);
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid SSH port "${String(port)}".`);
  }

  return { user, host, port };
}

/**
 * Wraps a single argument for safe POSIX remote shell execution without
 * allowing `$()`, backticks, semicolons, or whitespace splitting.
 */
export function shellQuotePosixArg(arg: string): string {
  if (arg.length === 0) {
    return "''";
  }
  if (/^[a-zA-Z0-9_./:=,@+-]+$/.test(arg)) {
    return arg;
  }
  return `'${arg.replace(/'/g, `'\\''`)}'`;
}

export function buildSafeRemoteCommand(command: string, args: readonly string[] = []): string {
  return [command, ...args].map(shellQuotePosixArg).join(' ');
}

export function windowsPathToWsl(winPath: string): string {
  const trimmed = winPath.trim();
  const driveMatch = trimmed.match(/^([a-zA-Z]):[\\/](.*)$/);
  if (!driveMatch) {
    return trimmed.replace(/\\/g, '/');
  }
  const drive = driveMatch[1].toLowerCase();
  const rest = driveMatch[2].replace(/\\/g, '/');
  return `/mnt/${drive}/${rest}`.replace(/\/+/g, '/');
}

export function wslPathToWindows(wslPath: string): string {
  const trimmed = wslPath.trim();
  const mntMatch = trimmed.match(/^\/mnt\/([a-zA-Z])(?:\/(.*))?$/);
  if (!mntMatch) {
    return trimmed;
  }
  const drive = mntMatch[1].toUpperCase();
  const rest = (mntMatch[2] ?? '').replace(/\//g, '\\');
  return rest ? `${drive}:\\${rest}` : `${drive}:\\`;
}
