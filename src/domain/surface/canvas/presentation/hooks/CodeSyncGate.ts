/**
 * CodeSyncGate — headless debounce core for the canvas live-edit flow.
 *
 * Purpose: eliminate the brute-force preview reload on every keystroke in the
 * Studio editor. Instead, edits batch silently for a configurable window
 * (default 300 ms) before propagating to the preview and to persistence
 * callbacks, so the preview re-renders once per edit burst, not per
 * character.
 *
 * Pure TypeScript (no React, no DOM): entirely unit-testable with jest fake
 * timers. The React adapter is `useDebouncedCodeSync` in this directory.
 */

export interface CodeSyncGateOptions {
  /** Milliseconds to wait after the last edit before flushing. Default 300. */
  readonly delayMs?: number;
}

export class CodeSyncGate {
  private readonly sink: (code: string) => void;
  private readonly delayMs: number;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private pending: string | null = null;

  constructor(sink: (code: string) => void, options?: CodeSyncGateOptions) {
    this.sink = sink;
    this.delayMs = options?.delayMs ?? 300;
  }

  /**
   * Feed the latest local code value through the gate. The sink callback
   * fires at most once per quiet window (after `delayMs` of silence).
   */
  public schedule(code: string): void {
    this.pending = code;
    this.clearTimer();
    this.timer = setTimeout(() => {
      this.timer = null;
      this.flush();
    }, this.delayMs);
  }

  /** Flush any pending value immediately (e.g. on blur or explicit save). */
  public flush(): void {
    if (this.pending === null) return;
    const value = this.pending;
    this.pending = null;
    this.clearTimer();
    this.sink(value);
  }

  /** Cancel a pending flush without firing the sink (e.g. teardown). */
  public cancel(): void {
    this.pending = null;
    this.clearTimer();
  }

  /** True when a debounced value is waiting to be flushed. */
  public isPending(): boolean {
    return this.pending !== null;
  }

  private clearTimer(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }
}
