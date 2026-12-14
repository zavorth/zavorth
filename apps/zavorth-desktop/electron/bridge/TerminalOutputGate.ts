/**
 * Pre-attach terminal output gate.
 *
 * A PTY starts emitting the moment it spawns, but the renderer only
 * subscribes after the start IPC resolves — the shell banner and early
 * output would be lost in that gap. The gate retains pre-attach output
 * (bounded tail) and a pending exit, flushing data-then-exit when the
 * renderer attaches. Callers arm a bounded auto-attach so a renderer
 * that never attaches cannot strand the buffer forever.
 */

export interface TerminalExitPayload {
  readonly code: number | null;
  readonly signal: string | null;
}

export interface TerminalOutputGateOptions {
  readonly onExitFlushed: () => void;
  readonly sendData: (data: string) => void;
  readonly sendExit: (payload: TerminalExitPayload) => void;
}

export const TERMINAL_MAX_PENDING_OUTPUT = 1024 * 1024;

export interface TerminalOutputGate {
  attach: () => void;
  data: (chunk: string) => void;
  exit: (payload: TerminalExitPayload) => void;
  readonly attached: boolean;
}

export function createTerminalOutputGate(options: TerminalOutputGateOptions): TerminalOutputGate {
  const { onExitFlushed, sendData, sendExit } = options;
  let attached = false;
  let pendingData = '';
  let pendingExit: TerminalExitPayload | null = null;

  const flushExit = (payload: TerminalExitPayload): void => {
    sendExit(payload);
    onExitFlushed();
  };

  return {
    attach(): void {
      if (attached) {
        return;
      }

      attached = true;

      if (pendingData) {
        sendData(pendingData);
        pendingData = '';
      }

      if (pendingExit) {
        const payload = pendingExit;
        pendingExit = null;
        flushExit(payload);
      }
    },
    data(chunk: string): void {
      if (attached) {
        sendData(chunk);
        return;
      }

      pendingData = `${pendingData}${chunk}`.slice(-TERMINAL_MAX_PENDING_OUTPUT);
    },
    exit(payload: TerminalExitPayload): void {
      if (attached) {
        flushExit(payload);
        return;
      }

      pendingExit = payload;
    },
    get attached(): boolean {
      return attached;
    },
  };
}

/**
 * The `LC_CTYPE` value a spawned shell/bash backend should inherit:
 * an existing value wins; darwin defaults to `UTF-8`; elsewhere prefer
 * `LANG`, falling back to `C.UTF-8`. Setting this explicitly avoids
 * glibc `setlocale: LC_CTYPE` warnings from the login shell.
 */
export function terminalLcCtype(
  env: Record<string, string | undefined>,
  platform: NodeJS.Platform = process.platform,
): string {
  const existing = env.LC_CTYPE?.trim();

  if (existing) {
    return existing;
  }

  if (platform === 'darwin') {
    return 'UTF-8';
  }

  return env.LANG?.trim() || 'C.UTF-8';
}
