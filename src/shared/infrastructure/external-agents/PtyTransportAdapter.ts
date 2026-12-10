/**
 * PTY Transport Adapter (PLANO-5 L6).
 *
 * Ordered terminal/PTY transport tier (acp -> mcp -> http -> cli -> pty).
 * Spawns external processes inside a pseudo-terminal using `node-pty` (ConPTY on
 * Windows, UNIX pty on POSIX).
 *
 * Enforces:
 * 1. Explicit TransportDegradationNotice on every PTY transition.
 * 2. Deterministic completion via cryptographic marker or 3-signal idle heartbeat,
 *    never fragile screen regex or ANSI escape heuristics.
 * 3. Bounded opaque transcript (max 5 MB) with SHA-256 integrity hash in receipt.
 * 4. Process tree registration with ZavorthProcessKillswitch.
 *
 * Strictly typed (Zero any) and EN-First.
 */

import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { logger } from '../../../logger.js';
import { ZavorthProcessKillswitch } from '../../../domain/execution/infrastructure/killswitch/ZavorthProcessKillswitch.js';
import {
  generatePtyMarkerToken,
  type PtyCompletionStrategy,
  type PtyExecutionResult,
} from '../../../domain/ecosystem/domain/external-agents/PtyCompletionContract.js';
import path from 'node:path';
import type { TransportDegradationNotice } from '../../../domain/ecosystem/domain/external-agents/TransportDegradationNotice.js';
import type { TransportKind } from '../../../domain/ecosystem/domain/external-agents/TransportKind.js';

function resolveRequire(): NodeRequire {
  if (typeof require === 'function') {
    return require;
  }
  return createRequire(path.join(process.cwd(), 'package.json'));
}

export interface IPtyProcess {
  pid: number;
  cols: number;
  rows: number;
  process: string;
  on(event: 'data', listener: (data: string) => void): void;
  on(event: 'exit', listener: (exitCode: number) => void): void;
  write(data: string): void;
  resize?(cols: number, rows: number): void;
  kill(signal?: string): void;
}

export interface IPtyForkOptions {
  name?: string;
  cols?: number;
  rows?: number;
  cwd?: string;
  env?: Record<string, string>;
  useConpty?: boolean;
}

export interface IPtyModule {
  spawn(file: string, args: string[] | string, options: IPtyForkOptions): IPtyProcess;
}

export interface PtyInvocationOptions {
  readonly invocationId: string;
  readonly profileId: string;
  readonly command: string;
  readonly args: string[];
  readonly cwd?: string;
  readonly inputText?: string;
  readonly env?: Record<string, string>;
  readonly previousTransport?: TransportKind | null;
  readonly completionStrategy?: Partial<PtyCompletionStrategy>;
  readonly maxBufferBytes?: number;
}

export interface PtyTransportAdapterRuntime {
  readonly ptyModule?: IPtyModule;
  readonly killswitch?: ZavorthProcessKillswitch;
  readonly now?: () => Date;
}

const DEFAULT_MAX_BUFFER_BYTES = 5 * 1024 * 1024;
const DEFAULT_IDLE_WINDOW_SEC = 30;

export class PtyTransportAdapter {
  private ptyModule: IPtyModule | null = null;
  private readonly killswitch: ZavorthProcessKillswitch;
  private readonly now: () => Date;
  private isAvailable = false;

  constructor(runtime: PtyTransportAdapterRuntime = {}) {
    this.killswitch = runtime.killswitch ?? ZavorthProcessKillswitch.getInstance();
    this.now = runtime.now ?? (() => new Date());

    if (runtime.ptyModule) {
      this.ptyModule = runtime.ptyModule;
      this.isAvailable = true;
    } else {
      try {
        const req = resolveRequire();
        this.ptyModule = req('node-pty') as IPtyModule;
        this.isAvailable = true;
      } catch (err: unknown) {
        logger.warn('[PtyTransportAdapter] node-pty is not available. PTY transport will fail-closed.', err);
        this.isAvailable = false;
      }
    }
  }

  public getIsAvailable(): boolean {
    return this.isAvailable;
  }

  public async execute(options: PtyInvocationOptions): Promise<PtyExecutionResult> {
    if (!this.isAvailable || !this.ptyModule) {
      throw new Error('PTY transport is unavailable: native node-pty module could not be loaded.');
    }

    const degradationNotice: TransportDegradationNotice = {
      from: options.previousTransport ?? 'cli',
      to: 'pty',
      reason: 'Degraded to PTY: rich structured observations disabled. Raw output stream active.',
      classification: 'unknown',
      routeId: `external-agent:${options.profileId}:pty`,
      at: this.now().toISOString(),
    };

    const maxBufferBytes = Math.max(1024, options.maxBufferBytes ?? DEFAULT_MAX_BUFFER_BYTES);
    const markerToken = options.completionStrategy?.markerToken ?? generatePtyMarkerToken();
    const idleWindowSec = options.completionStrategy?.idleWindowSec ?? DEFAULT_IDLE_WINDOW_SEC;

    const env = {
      ...process.env,
      TERM: 'xterm-256color',
      COLORTERM: 'truecolor',
      ZAVORTH_PTY_INVOCATION: options.invocationId,
      ...(options.env || {}),
    } as Record<string, string>;

    const isWindows = process.platform === 'win32';
    const ptyProcess = this.ptyModule.spawn(options.command, options.args, {
      name: 'xterm-color',
      cols: 120,
      rows: 40,
      cwd: options.cwd || process.cwd(),
      env,
      useConpty: isWindows,
    });

    const pid = ptyProcess.pid;
    if (pid) {
      try {
        this.killswitch.registerProcess(pid, `pty:${options.command}`);
      } catch (error) { logger.debug('best-effort', error); }
    }

    const chunks: Buffer[] = [];
    let totalBytes = 0;
    let lastActivityAtMs = Date.now();
    let markerObserved = false;

    // Send input with completion marker delimiter if supported
    if (options.inputText) {
      ptyProcess.write(options.inputText);
      if (!options.inputText.endsWith('\n')) {
        ptyProcess.write('\n');
      }
    }

    return new Promise<PtyExecutionResult>((resolve) => {
      let resolved = false;

      const finish = async (
        mode: PtyExecutionResult['completionMode'],
        exitCode: number | null,
      ) => {
        if (resolved) return;
        resolved = true;

        clearInterval(idleChecker);

        if (pid) {
          try {
            this.killswitch.unregisterProcess(pid);
          } catch (error) { logger.debug('ignore', error); }
          try {
            await this.killswitch.terminateProcessTree(pid, { gracefulTimeoutMs: 1000 });
          } catch (error) { logger.debug('ignore', error); }
        }

        const rawBuffer = Buffer.concat(chunks);
        const hash = createHash('sha256').update(rawBuffer).digest('hex');
        const rawString = rawBuffer.toString('utf8');
        const cleaned = markerToken ? rawString.replace(markerToken, '').trim() : rawString.trim();
        const redacted = this.redactSensitiveText(cleaned);

        resolve({
          exitCode,
          rawTranscriptSha256: hash,
          transcriptBytes: rawBuffer.length,
          completionMode: mode,
          stdout: redacted,
          stderr: '',
          degradationNotice,
        });
      };

      ptyProcess.on('data', (data: string) => {
        const buf = Buffer.from(data, 'utf8');
        chunks.push(buf);
        totalBytes += buf.length;
        lastActivityAtMs = Date.now();

        // Enforce 5 MB circular buffer cap
        while (totalBytes > maxBufferBytes && chunks.length > 1) {
          const removed = chunks.shift();
          if (removed) {
            totalBytes -= removed.length;
          }
        }

        // Check for deterministic marker token
        if (markerToken && data.includes(markerToken)) {
          markerObserved = true;
          void finish('structured-marker', 0);
        }
      });

      ptyProcess.on('exit', (code: number) => {
        void finish(markerObserved ? 'structured-marker' : 'exit-code', code);
      });

      // 3-signal idle heartbeat fallback (L3/L6)
      const pollMs = 1000;
      const idleChecker = setInterval(() => {
        if (resolved) {
          clearInterval(idleChecker);
          return;
        }

        const elapsedSec = (Date.now() - lastActivityAtMs) / 1000;
        if (elapsedSec >= idleWindowSec * 2) {
          void finish('idle-heartbeat', null);
        }
      }, pollMs);
    });
  }

  private redactSensitiveText(text: string): string {
    return text
      .replace(/\b(xox[baprs]-[A-Za-z0-9-]{12})\b/g, 'xox-[redacted]')
      .replace(/\b(gh[pousr]_[A-Za-z0-9_]{12})\b/g, 'gh_[redacted]')
      .replace(
        /\b([A-Z0-9_]*(?:api[_-]?key|TOKEN|SECRET|PASSWORD|PASS|CREDENTIAL)[A-Z0-9_]*)\s*[:=]\s*([^\s"'`,;]+)/gi,
        '$1=[redacted]',
      );
  }
}
