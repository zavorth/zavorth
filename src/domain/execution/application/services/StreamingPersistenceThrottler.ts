export interface StreamingPersistenceThrottlerOptions<TState> {
  readonly intervalMs?: number;
  readonly onFlush: (key: string, state: TState) => Promise<void> | void;
}

interface PendingEntry<TState> {
  state: TState;
  timer: ReturnType<typeof setTimeout> | null;
  dirty: boolean;
}

const DEFAULT_FLUSH_INTERVAL_MS = 1_000;

/**
 * Coalesces high-frequency streaming deltas into bounded periodic write
 * windows (default 1s) while guaranteeing immediate flushes on turn completion,
 * error, or shutdown. Prevents SQLite/disk write thrashing during long streams.
 */
export class StreamingPersistenceThrottler<TState> {
  private readonly intervalMs: number;
  private readonly onFlush: (key: string, state: TState) => Promise<void> | void;
  private readonly entries = new Map<string, PendingEntry<TState>>();
  private flushCount = 0;

  constructor(options: StreamingPersistenceThrottlerOptions<TState>) {
    this.intervalMs = Math.max(50, options.intervalMs ?? DEFAULT_FLUSH_INTERVAL_MS);
    this.onFlush = options.onFlush;
  }

  public enqueue(key: string, state: TState): void {
    const existing = this.entries.get(key);
    if (existing) {
      existing.state = state;
      existing.dirty = true;
      return;
    }

    const entry: PendingEntry<TState> = {
      state,
      dirty: true,
      timer: null,
    };
    entry.timer = setTimeout(() => {
      void this.flushKey(key);
    }, this.intervalMs);
    this.entries.set(key, entry);
  }

  public async flushKey(key: string): Promise<boolean> {
    const entry = this.entries.get(key);
    if (!entry) return false;
    if (entry.timer !== null) {
      clearTimeout(entry.timer);
      entry.timer = null;
    }
    this.entries.delete(key);
    if (!entry.dirty) return false;
    this.flushCount += 1;
    await this.onFlush(key, entry.state);
    return true;
  }

  public async flushAll(): Promise<number> {
    const keys = Array.from(this.entries.keys());
    let flushed = 0;
    for (const key of keys) {
      if (await this.flushKey(key)) {
        flushed += 1;
      }
    }
    return flushed;
  }

  public getFlushCount(): number {
    return this.flushCount;
  }

  public getPendingCount(): number {
    return this.entries.size;
  }
}
