import { appendTranscriptChunk, tailTranscript } from './terminal-transcript.js';
import type { PtyTransportPort, TerminalSessionSnapshot, TerminalSessionStatus } from './terminal-session.port.js';

export interface IsolatedTerminalOptions {
  readonly sessionId: string;
  readonly transport: PtyTransportPort;
  readonly pollIntervalMs?: number;
  readonly maxLines?: number;
  readonly maxBackoffMs?: number;
}

export interface IsolatedTerminalSession {
  readonly sessionId: string;
  readSnapshot(): TerminalSessionSnapshot;
  readTail(count: number): readonly string[];
  start(): void;
  stop(): void;
  write(text: string): Promise<boolean>;
  subscribe(listener: () => void): () => void;
}

const DEFAULT_POLL_MS = 800;
const DEFAULT_MAX_LINES = 2000;
const DEFAULT_MAX_BACKOFF_MS = 8000;

/**
 * Isolated terminal session. Each instance owns its sequence cursor and
 * transcript buffer, so multiple tabs never share or interleave state —
 * the OpenClaw per-tab ghostty isolation pattern, over the governed
 * Zavorth PTY backend (/api/v2/workspace/pty/*).
 */
export function createIsolatedTerminalSession(options: IsolatedTerminalOptions): IsolatedTerminalSession {
  const pollIntervalMs = options.pollIntervalMs ?? DEFAULT_POLL_MS;
  const maxLines = options.maxLines ?? DEFAULT_MAX_LINES;
  const maxBackoffMs = options.maxBackoffMs ?? DEFAULT_MAX_BACKOFF_MS;
  let status: TerminalSessionStatus = 'disconnected';
  let lastSeq = 0;
  let lines: readonly string[] = [];
  let error: string | null = null;
  let timer: number | null = null;
  let backoffMs = pollIntervalMs;
  let stopped = true;
  const listeners = new Set<() => void>();

  const emit = (): void => {
    for (const listener of Array.from(listeners)) {
      try {
        listener();
      } catch {
        continue;
      }
    }
  };

  const schedule = (delayMs: number): void => {
    if (stopped) return;
    if (timer !== null) globalThis.clearTimeout(timer);
    timer = Number(globalThis.setTimeout(() => void poll().catch(() => undefined), delayMs));
  };

  const poll = async (): Promise<void> => {
    if (stopped) return;
    try {
      const chunks = await options.transport.fetchOutput(options.sessionId, lastSeq);
      backoffMs = pollIntervalMs;
      if (status !== 'live') {
        status = 'live';
        error = null;
      }
      for (const chunk of chunks) {
        if (typeof chunk.seq === 'number' && chunk.seq > lastSeq) lastSeq = chunk.seq;
        if (typeof chunk.data === 'string' && chunk.data.length > 0) {
          lines = appendTranscriptChunk(lines, chunk.data, maxLines);
        }
      }
      emit();
    } catch (pollError: unknown) {
      status = 'error';
      error = pollError instanceof Error ? pollError.message : String(pollError);
      backoffMs = Math.min(maxBackoffMs, backoffMs * 2);
      emit();
    }
    schedule(backoffMs);
  };

  return {
    sessionId: options.sessionId,
    readSnapshot: (): TerminalSessionSnapshot => ({
      sessionId: options.sessionId,
      status,
      lastSeq,
      lineCount: lines.length,
      error,
    }),
    readTail: (count: number): readonly string[] => tailTranscript(lines, count),
    start: (): void => {
      if (!stopped) return;
      stopped = false;
      status = 'connecting';
      error = null;
      backoffMs = pollIntervalMs;
      emit();
      schedule(0);
    },
    stop: (): void => {
      stopped = true;
      if (timer !== null) {
        globalThis.clearTimeout(timer);
        timer = null;
      }
      if (status === 'connecting' || status === 'live' || status === 'error') {
        status = 'closed';
        emit();
      }
    },
    write: async (text: string): Promise<boolean> => {
      try {
        const receipt = await options.transport.writeInput(options.sessionId, text);
        return receipt.accepted;
      } catch {
        return false;
      }
    },
    subscribe: (listener: () => void): (() => void) => {
      listeners.add(listener);
      return (): void => {
        listeners.delete(listener);
      };
    },
  };
}
