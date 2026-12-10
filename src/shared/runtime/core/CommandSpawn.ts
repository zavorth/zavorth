import { execFileSync, spawn, spawnSync, type ChildProcess, type ExecFileSyncOptions, type SpawnOptions, type SpawnSyncOptions, type SpawnSyncReturns } from 'child_process';
import { logger } from '../../../logger.js';

/** Characters that cmd.exe treats as syntax; each must be caret-escaped. */
const WINDOWS_CMD_METACHARACTERS: readonly string[] = ['"', '^', '&', '|', '<', '>', '(', ')', '%', '!'];

function isWhitespaceCharacter(character: string): boolean {
  return character === ' ' || character === '\t' || character === '\n' || character === '\r' || character === '\f' || character === '\v';
}

function requiresWindowsQuoting(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const character = value.charAt(i);
    if (isWhitespaceCharacter(character) || WINDOWS_CMD_METACHARACTERS.includes(character)) {
      return true;
    }
  }
  return false;
}

function quoteWindowsArg(value: string): string {
  const normalized = String(value ?? '');
  if (!normalized) {
    return '""';
  }
  if (!requiresWindowsQuoting(normalized)) {
    return normalized;
  }
  // Inside double quotes cmd.exe treats parentheses and other metacharacters
  // literally; caret-escaping them would leak literal carets into argv.
  // Only embedded quotes need doubling, mirroring quoteWindowsShellToken.
  return `"${normalized.replace(/"/gu, '""')}"`;
}

/**
 * Quote one token for a cmd.exe-assembled command line (shell:true on Windows).
 * Doubles embedded quotes so cmd passes them through; wraps token only when needed.
 */
export function quoteWindowsShellToken(token: string): string {
  const escaped = token.replace(/"/gu, '""');
  return /\s|"/u.test(token) ? `"${escaped}"` : escaped;
}

/** Platform-safe argv spawn: no shell on POSIX, cmd.exe /c with per-token escaping on Windows. */
export type CommandSpawnImpl = (command: string, args: string[], options: SpawnOptions) => ChildProcess;

/** Platform-safe synchronous spawn returning the process result instead of throwing on exit codes. */
export type CommandSyncImpl = (
  command: string,
  args: readonly string[],
  options: SpawnSyncOptions & { input?: string },
) => SpawnSyncReturns<string | Buffer>;

export function spawnCommand(command: string, args: string[], options: SpawnOptions = {}): ChildProcess {
  if (process.platform !== 'win32') {
    return spawn(command, [...args], {
      ...options,
      shell: false,
    });
  }

  const commandLine = '"' + [command, ...args].map(quoteWindowsArg).join(' ') + '"';
  return spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', commandLine], {
    ...options,
    shell: false,
    windowsVerbatimArguments: true,
  });
}

export function spawnCommandSync(
  command: string,
  args: readonly string[],
  options: SpawnSyncOptions & { input?: string } = {},
): SpawnSyncReturns<string | Buffer> {
  if (process.platform !== 'win32') {
    return spawnSync(command, [...args], {
      ...options,
      shell: false,
    });
  }

  const commandLine = '"' + [command, ...args].map(quoteWindowsArg).join(' ') + '"';
  return spawnSync(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', commandLine], {
    ...options,
    shell: false,
    windowsVerbatimArguments: true,
  });
}

export function spawnNativeCommand(
  command: string,
  args: string[],
  options: SpawnOptions = {},
): ChildProcess {
  return spawn(command, args, {
    ...options,
    shell: false,
  });
}

export function spawnShellCommand(commandLine: string, options: SpawnOptions = {}): ChildProcess {
  if (process.platform === 'win32') {
    return spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', commandLine], {
      ...options,
      shell: false,
    });
  }

  return spawn('/bin/sh', ['-lc', commandLine], {
    ...options,
    shell: false,
  });
}

export function execCommandSync(command: string, args: readonly string[], options: ExecFileSyncOptions = {}): string | Buffer {
  if (process.platform !== 'win32') {
    return execFileSync(command, args, {
      ...options,
      shell: false,
    });
  }

  const commandLine = '"' + [command, ...args].map(quoteWindowsArg).join(' ') + '"';
  // windowsVerbatimArguments is a documented Node option missing from this
  // @types/node revision's ExecFileSyncOptions; declare the intersection.
  type VerbatimExecOptions = ExecFileSyncOptions & { windowsVerbatimArguments?: boolean };
  const execOptions: VerbatimExecOptions = {
    ...options,
    shell: false,
    windowsVerbatimArguments: true,
  };
  return execFileSync(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', commandLine], execOptions);
}

export function execNativeCommandSync(
  command: string,
  args: readonly string[],
  options: ExecFileSyncOptions = {},
): string | Buffer {
  return execFileSync(command, args, {
    ...options,
    shell: false,
  });
}

/**
 * Best-effort process-tree kill, shared by every child-process runner so
 * timeout and abort paths terminate the same way on every platform.
 */
export function killChildProcess(child: ChildProcess): void {
  try {
    if (process.platform === 'win32' && child.pid) {
      execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    } else {
      child.kill('SIGKILL');
    }
  } catch (error) { logger.debug('Best effort: the process may already be gone.', error); }
}

/**
 * Links an AbortSignal to a live child process. Kills promptly on abort and
 * returns an unlink function for settlement cleanup. No-op without a signal.
 */
export function linkAbortToKill(child: ChildProcess, signal: AbortSignal | null | undefined): () => void {
  if (!signal) {
    return () => undefined;
  }
  if (signal.aborted) {
    killChildProcess(child);
    return () => undefined;
  }
  const onAbort = (): void => {
    killChildProcess(child);
  };
  signal.addEventListener('abort', onAbort, { once: true });
  return () => signal.removeEventListener('abort', onAbort);
}
