import { execFileSync, spawn, type ChildProcess, type ExecFileSyncOptions, type SpawnOptions } from 'child_process';

function quoteWindowsArg(value: string): string {
  const normalized = String(value ?? '');
  if (!normalized) {
    return '""';
  }

  if (!/[\s"&()<>^|%!]/.test(normalized)) {
    return normalized;
  }

  const escaped = normalized.replace(/(["^&|<>()%!])/g, '^$1');
  return `"${escaped}"`;
}

/**
 * Quote one token for a cmd.exe-assembled command line (shell:true on Windows).
 * Doubles embedded quotes so cmd passes them through; wraps token only when needed.
 */
export function quoteWindowsShellToken(token: string): string {
  const escaped = token.replace(/"/gu, '""');
  return /\s|"/u.test(token) ? `"${escaped}"` : escaped;
}


export function spawnCommand(command: string, args: string[], options: SpawnOptions = {}): ChildProcess {
  if (process.platform !== 'win32') {
    return spawn(command, args, {
      ...options,
      shell: false,
    });
  }

  const commandLine = [command, ...args].map(quoteWindowsArg).join(' ');
  return spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', commandLine], {
    ...options,
    shell: false,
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

export function execCommandSync(command: string, args: string[], options: ExecFileSyncOptions = {}): string | Buffer {
  if (process.platform !== 'win32') {
    return execFileSync(command, args, {
      ...options,
      shell: false,
    });
  }

  const commandLine = [command, ...args].map(quoteWindowsArg).join(' ');
  return execFileSync(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', commandLine], {
    ...options,
    shell: false,
  });
}

export function execNativeCommandSync(
  command: string,
  args: string[],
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
  } catch {
    // Best effort: the process may already be gone.
  }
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
