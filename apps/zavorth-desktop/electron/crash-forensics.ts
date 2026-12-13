/**
 * Last-chance forensics for the Electron main process.
 *
 * Electron installs its own `uncaughtException` listener and only warns on
 * unhandled rejections, so the app usually survives — but the reason lands on
 * stderr alone, which is discarded entirely when the app is launched from
 * Finder or the Start menu. Recording the fault synchronously keeps a
 * main-process failure visible after the fact instead of buried in a
 * console nobody can read later.
 */

export interface CrashForensicsTarget {
  on: (event: 'uncaughtException' | 'unhandledRejection', listener: (value: unknown) => void) => unknown;
}

export interface CrashForensicsOptions {
  flush: () => void;
  log: (message: string) => void;
  target?: CrashForensicsTarget;
}

/** Render a thrown value for the log, preferring a stack over a bare message. */
export function describeCrashReason(reason: unknown): string {
  if (reason instanceof Error) {
    return reason.stack || reason.message || reason.name || 'Error';
  }

  if (typeof reason === 'string') {
    return reason;
  }

  try {
    return JSON.stringify(reason) ?? String(reason);
  } catch {
    return String(reason);
  }
}

/**
 * Record main-process faults and flush synchronously, since a fault that
 * does prove fatal leaves no chance for a batched async flush.
 */
export function installCrashForensics({ flush, log, target = process }: CrashForensicsOptions): void {
  const record = (label: string) => (reason: unknown) => {
    log(`[main] ${label}: ${describeCrashReason(reason)}`);
    flush();
  };

  target.on('uncaughtException', record('Uncaught exception'));
  target.on('unhandledRejection', record('Unhandled rejection'));
}
