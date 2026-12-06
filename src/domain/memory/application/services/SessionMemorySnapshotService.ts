import { createHash } from 'node:crypto';
import fs from 'node:fs';

export const DEFAULT_MEMORY_SNAPSHOT_MAX_CHARS = 2200;
export const DEFAULT_USER_SNAPSHOT_MAX_CHARS = 1375;
const DEFAULT_MAX_CACHED_SESSIONS = 256;

export interface FrozenSessionMemorySnapshot {
  readonly sessionId: string;
  readonly memoryContent: string;
  readonly userContent: string;
  readonly digest: string;
  readonly frozenAtIso: string;
  readonly fromCache: boolean;
}

export interface SessionMemorySourceInput {
  readonly memoryFilePath?: string;
  readonly userFilePath?: string;
  readonly memoryText?: string;
  readonly userText?: string;
  readonly maxMemoryChars?: number;
  readonly maxUserChars?: number;
}

function readCappedFile(filePath: string | undefined, maxChars: number): string {
  if (!filePath) return '';
  try {
    if (!fs.existsSync(filePath)) return '';
    return fs.readFileSync(filePath, 'utf8').trim().slice(0, maxChars);
  } catch {
    return '';
  }
}

/**
 * Freezes MEMORY.md and USER.md at session start so mid-session memory writes
 * persist to disk without mutating the live system prompt prefix (preserving KV-cache hits).
 */
export class SessionMemorySnapshotService {
  private readonly snapshots = new Map<string, FrozenSessionMemorySnapshot>();
  private readonly maxSessions: number;

  constructor(options?: { readonly maxSessions?: number }) {
    this.maxSessions = Math.max(1, options?.maxSessions ?? DEFAULT_MAX_CACHED_SESSIONS);
  }

  public getOrFreeze(
    sessionId: string,
    source: SessionMemorySourceInput,
    now: () => Date = () => new Date(),
  ): FrozenSessionMemorySnapshot {
    const key = sessionId.trim();
    const existing = this.snapshots.get(key);
    if (existing) {
      return { ...existing, fromCache: true };
    }

    const maxMemoryChars = source.maxMemoryChars ?? DEFAULT_MEMORY_SNAPSHOT_MAX_CHARS;
    const maxUserChars = source.maxUserChars ?? DEFAULT_USER_SNAPSHOT_MAX_CHARS;

    const memoryContent =
      source.memoryText !== undefined
        ? source.memoryText.trim().slice(0, maxMemoryChars)
        : readCappedFile(source.memoryFilePath, maxMemoryChars);
    const userContent =
      source.userText !== undefined
        ? source.userText.trim().slice(0, maxUserChars)
        : readCappedFile(source.userFilePath, maxUserChars);

    const digest = createHash('sha256')
      .update(JSON.stringify({ memoryContent, userContent }))
      .digest('hex');

    const snapshot: FrozenSessionMemorySnapshot = {
      sessionId: key,
      memoryContent,
      userContent,
      digest,
      frozenAtIso: now().toISOString(),
      fromCache: false,
    };

    if (this.snapshots.size >= this.maxSessions) {
      const oldestKey = this.snapshots.keys().next().value;
      if (oldestKey !== undefined) {
        this.snapshots.delete(oldestKey);
      }
    }
    this.snapshots.set(key, snapshot);
    return snapshot;
  }

  public invalidateSession(sessionId: string): boolean {
    return this.snapshots.delete(sessionId.trim());
  }

  public clear(): void {
    this.snapshots.clear();
  }

  public size(): number {
    return this.snapshots.size;
  }
}

export const sharedSessionMemorySnapshotService = new SessionMemorySnapshotService();
