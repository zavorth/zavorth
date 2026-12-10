import { exec } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { logger } from '../../../logger.js';

export type ZeroTokenWatchKind = 'file' | 'port' | 'command';
export type ZeroTokenWatchStatus = 'idle' | 'running' | 'cooldown' | 'paused';

export interface ZeroTokenWatchRecord {
  readonly id: string;
  readonly kind: ZeroTokenWatchKind;
  readonly target: string;
  readonly command?: string;
  readonly status: ZeroTokenWatchStatus;
  readonly wakeCount: number;
  readonly lastWakeAtMs: number | null;
  readonly cooldownMs: number;
  readonly tokensSpent: 0;
}

export interface AddZeroTokenWatchInput {
  readonly id?: string;
  readonly kind: ZeroTokenWatchKind;
  readonly target: string;
  readonly command?: string;
  readonly cooldownMs?: number;
  readonly pollIntervalMs?: number;
}

interface InternalWatchEntry {
  id: string;
  kind: ZeroTokenWatchKind;
  target: string;
  command?: string;
  status: ZeroTokenWatchStatus;
  wakeCount: number;
  lastWakeAtMs: number | null;
  cooldownMs: number;
  pollIntervalMs: number;
  lastFingerprint: string | null;
  lastPortOpen: boolean | null;
  fsWatcher: fs.FSWatcher | null;
  timer: ReturnType<typeof setInterval> | null;
  events: Array<{ event: string; target: string; timestamp: string }>;
}

function probeTcpPort(host: string, port: number, timeoutMs = 1000): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let settled = false;
    const finish = (open: boolean) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(open);
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
    socket.connect(port, host);
  });
}

function runCommandOutput(command: string, cwd: string): Promise<string> {
  return new Promise((resolve) => {
    exec(command, { cwd, timeout: 10000, maxBuffer: 256 * 1024 }, (err, stdout, stderr) => {
      const code = err && typeof err.code === 'number' ? err.code : err ? 1 : 0;
      resolve(`${code}\n${stdout || ''}\n${stderr || ''}`);
    });
  });
}

/**
 * Unified zero-token watch engine shared by both the agent (`zavorth_file_watcher`)
 * and the Desktop WatchesPane (`zavorth:watches:*` IPC). Monitors files, TCP ports,
 * and command output diffs without invoking an LLM until a real change occurs.
 */
export class ZeroTokenWatchEngine {
  private readonly entries = new Map<string, InternalWatchEntry>();

  public list(): ZeroTokenWatchRecord[] {
    return Array.from(this.entries.values()).map((entry) => this.toRecord(entry));
  }

  public getEvents(id: string): Array<{ event: string; target: string; timestamp: string }> {
    return [...(this.entries.get(id)?.events ?? [])];
  }

  public add(input: AddZeroTokenWatchInput): ZeroTokenWatchRecord {
    const target = input.target.trim();
    if (!target) {
      throw new Error('Watch target cannot be empty.');
    }
    const id = input.id?.trim() || `watch-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    if (this.entries.has(id)) {
      this.remove(id);
    }

    const entry: InternalWatchEntry = {
      id,
      kind: input.kind,
      target,
      command: input.command?.trim() || undefined,
      status: 'idle',
      wakeCount: 0,
      lastWakeAtMs: null,
      cooldownMs: typeof input.cooldownMs === 'number' && input.cooldownMs >= 250 ? input.cooldownMs : 2000,
      pollIntervalMs: typeof input.pollIntervalMs === 'number' && input.pollIntervalMs >= 500 ? input.pollIntervalMs : 3000,
      lastFingerprint: null,
      lastPortOpen: null,
      fsWatcher: null,
      timer: null,
      events: [],
    };
    this.entries.set(id, entry);
    this.startEntry(entry);
    return this.toRecord(entry);
  }

  public pause(id: string): boolean {
    const entry = this.entries.get(id);
    if (!entry) return false;
    this.stopHandles(entry);
    entry.status = 'paused';
    return true;
  }

  public resume(id: string): boolean {
    const entry = this.entries.get(id);
    if (!entry) return false;
    if (entry.status !== 'paused') return true;
    entry.status = 'idle';
    this.startEntry(entry);
    return true;
  }

  public remove(id: string): boolean {
    const entry = this.entries.get(id);
    if (!entry) return false;
    this.stopHandles(entry);
    this.entries.delete(id);
    return true;
  }

  public disposeAll(): void {
    for (const entry of this.entries.values()) {
      this.stopHandles(entry);
    }
    this.entries.clear();
  }

  private toRecord(entry: InternalWatchEntry): ZeroTokenWatchRecord {
    return {
      id: entry.id,
      kind: entry.kind,
      target: entry.target,
      ...(entry.command ? { command: entry.command } : {}),
      status: entry.status,
      wakeCount: entry.wakeCount,
      lastWakeAtMs: entry.lastWakeAtMs,
      cooldownMs: entry.cooldownMs,
      tokensSpent: 0,
    };
  }

  private recordWake(entry: InternalWatchEntry, eventLabel: string, detailTarget: string): void {
    const now = Date.now();
    if (entry.lastWakeAtMs !== null && now - entry.lastWakeAtMs < entry.cooldownMs) {
      entry.status = 'cooldown';
      return;
    }
    entry.wakeCount += 1;
    entry.lastWakeAtMs = now;
    entry.status = 'idle';
    entry.events.push({
      event: eventLabel,
      target: detailTarget,
      timestamp: new Date(now).toISOString(),
    });
    if (entry.events.length > 100) {
      entry.events.shift();
    }
  }

  private startEntry(entry: InternalWatchEntry): void {
    if (entry.kind === 'file') {
      const watchTarget = path.resolve(entry.target.replace(/\*.*$/, '') || '.');
      if (!fs.existsSync(watchTarget)) {
        return;
      }
      try {
        entry.fsWatcher = fs.watch(watchTarget, { recursive: true }, (eventType, filename) => {
          if (entry.status === 'paused') return;
          const changed = filename ? path.join(watchTarget, filename) : watchTarget;
          this.recordWake(entry, eventType, changed);
        });
        entry.fsWatcher.on('error', () => {
          this.stopHandles(entry);
        });
      } catch (error) { logger.debug('Ignore watch start failure on invalid/unreadable paths', error); }
      return;
    }

    if (entry.kind === 'port') {
      const port = Number.parseInt(entry.target, 10);
      if (!Number.isFinite(port) || port <= 0 || port > 65535) return;
      entry.timer = setInterval(() => {
        if (entry.status === 'paused') return;
        void probeTcpPort('127.0.0.1', port).then((isOpen) => {
          if (entry.lastPortOpen !== null && entry.lastPortOpen !== isOpen) {
            this.recordWake(entry, isOpen ? 'port_up' : 'port_down', `127.0.0.1:${port}`);
          }
          entry.lastPortOpen = isOpen;
        });
      }, entry.pollIntervalMs);
      entry.timer.unref?.();
      return;
    }

    if (entry.kind === 'command') {
      const cmd = entry.command || entry.target;
      const cwd = process.cwd();
      entry.timer = setInterval(() => {
        if (entry.status === 'paused') return;
        void runCommandOutput(cmd, cwd).then((output) => {
          if (entry.lastFingerprint !== null && entry.lastFingerprint !== output) {
            this.recordWake(entry, 'output_changed', cmd);
          }
          entry.lastFingerprint = output;
        });
      }, entry.pollIntervalMs);
      entry.timer.unref?.();
    }
  }

  private stopHandles(entry: InternalWatchEntry): void {
    if (entry.fsWatcher) {
      try {
        entry.fsWatcher.close();
      } catch (error) { logger.debug('Ignore close errors', error); }
      entry.fsWatcher = null;
    }
    if (entry.timer) {
      clearInterval(entry.timer);
      entry.timer = null;
    }
  }
}

let sharedEngine: ZeroTokenWatchEngine | null = null;

export function getSharedZeroTokenWatchEngine(): ZeroTokenWatchEngine {
  if (!sharedEngine) {
    sharedEngine = new ZeroTokenWatchEngine();
  }
  return sharedEngine;
}
