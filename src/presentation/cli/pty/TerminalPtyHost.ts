import { spawn, type ChildProcess } from 'node:child_process';
import { logger } from '../../../logger.js';

/**
 * TerminalPtyHost — managed subprocess sessions for the CLI.
 *
 * A real pseudoterminal needs a native binding (node-pty), which this runtime
 * does not bundle. This host therefore defines the PtyBackend port and ships a
 * dependency-free spawn-based backend (pipes, no raw PTY) as the production
 * default, with a bounded transcript ring buffer. Swapping in a node-pty
 * backend later requires no caller changes.
 */

export interface PtyWriteResult {
  readonly accepted: boolean;
}

export interface PtyExitRecord {
  readonly code: number | null;
  readonly signal: string | null;
}

export interface PtyBackend {
  readonly kind: 'spawn' | 'pty';
  start(command: string, args: readonly string[], cwd: string): void;
  write(data: string): PtyWriteResult;
  resize(cols: number, rows: number): void;
  kill(signal?: string): void;
  onData(listener: (chunk: string) => void): () => void;
  onExit(listener: (exit: PtyExitRecord) => void): () => void;
  readonly running: boolean;
}

const DEFAULT_TRANSCRIPT_LIMIT = 5000;

export class SpawnPtyBackend implements PtyBackend {
  public readonly kind = 'spawn' as const;
  private child: ChildProcess | null = null;
  private readonly dataListeners = new Set<(chunk: string) => void>();
  private readonly exitListeners = new Set<(exit: PtyExitRecord) => void>();

  public get running(): boolean {
    return this.child !== null && this.child.exitCode === null && this.child.signalCode === null;
  }

  public start(command: string, args: readonly string[], cwd: string): void {
    this.kill();
    const child = spawn(command, [...args], { cwd, windowsHide: true, shell: false });
    this.child = child;
    child.stdout?.on('data', (chunk: Buffer) => this.emitData(chunk.toString('utf8')));
    child.stderr?.on('data', (chunk: Buffer) => this.emitData(chunk.toString('utf8')));
    child.on('error', () => this.handleExit({ code: null, signal: null }));
    child.on('close', (code, signal) => this.handleExit({ code, signal }));
  }

  public write(data: string): PtyWriteResult {
    if (!this.child?.stdin || !this.running) return { accepted: false };
    try {
      this.child.stdin.write(data);
      return { accepted: true };
    } catch {
      return { accepted: false };
    }
  }

  public resize(): void {
    return;
  }

  public kill(signal = 'SIGTERM'): void {
    const child = this.child;
    this.child = null;
    if (!child) return;
    try {
      child.kill(signal as NodeJS.Signals);
    } catch {
      return;
    }
  }

  public onData(listener: (chunk: string) => void): () => void {
    this.dataListeners.add(listener);
    return (): void => {
      this.dataListeners.delete(listener);
    };
  }

  public onExit(listener: (exit: PtyExitRecord) => void): () => void {
    this.exitListeners.add(listener);
    return (): void => {
      this.exitListeners.delete(listener);
    };
  }

  private emitData(chunk: string): void {
    for (const listener of Array.from(this.dataListeners)) {
      try {
        listener(chunk);
      } catch {
        continue;
      }
    }
  }

  private handleExit(exit: PtyExitRecord): void {
    this.child = null;
    for (const listener of Array.from(this.exitListeners)) {
      try {
        listener(exit);
      } catch {
        continue;
      }
    }
  }
}

export interface TerminalPtyHostOptions {
  readonly backend?: PtyBackend;
  readonly transcriptLimit?: number;
}

export class TerminalPtyHost {
  private readonly backend: PtyBackend;
  private readonly transcriptLimit: number;
  private transcript: string[] = [];
  private detach: Array<() => void> = [];

  public constructor(options: TerminalPtyHostOptions = {}) {
    this.backend = options.backend ?? new SpawnPtyBackend();
    this.transcriptLimit = options.transcriptLimit ?? DEFAULT_TRANSCRIPT_LIMIT;
  }

  public open(command: string, args: readonly string[], cwd: string): void {
    for (const release of this.detach) {
      try {
        release();
      } catch (error) { logger.debug('Best-effort listener release; keep opening the session.', error); }
    }
    this.detach = [
      this.backend.onData((chunk) => this.appendTranscript(chunk)),
      this.backend.onExit(() => undefined),
    ];
    this.backend.start(command, args, cwd);
  }

  public get running(): boolean {
    return this.backend.running;
  }

  public get backendKind(): PtyBackend['kind'] {
    return this.backend.kind;
  }

  public write(data: string): PtyWriteResult {
    return this.backend.write(data);
  }

  public readTranscript(): string {
    return this.transcript.join('');
  }

  public readTailLines(count: number): string[] {
    const lines = this.readTranscript().split(/\r?\n/);
    return lines.slice(Math.max(0, lines.length - count));
  }

  public close(signal?: string): void {
    this.backend.kill(signal);
  }

  private appendTranscript(chunk: string): void {
    this.transcript.push(chunk);
    const lines = this.readTranscript().split(/\r?\n/);
    if (lines.length > this.transcriptLimit) {
      this.transcript = lines.slice(-this.transcriptLimit);
    }
  }
}
