export type PrefixCacheGateReleaseReason = 'leader_warm' | 'leader_failed' | 'timeout';

/**
 * Coordinates parallel subagent fan-out so sibling workers wait briefly for the leader's
 * first streamed chunk to warm shared provider prefix caches, with a strict timeout guarantee
 * so sibling workers can never deadlock.
 */
export class SubagentPrefixCacheGate {
  readonly #maxWaitMs: number;
  #released: PrefixCacheGateReleaseReason | null = null;
  readonly #waiters: Array<(reason: PrefixCacheGateReleaseReason) => void> = [];

  constructor(maxWaitMs: number = 4_000) {
    this.#maxWaitMs = Math.max(50, maxWaitMs);
  }

  get releaseReason(): PrefixCacheGateReleaseReason | null {
    return this.#released;
  }

  signalLeaderWarm(): void {
    this.#release('leader_warm');
  }

  signalLeaderFailed(): void {
    this.#release('leader_failed');
  }

  waitForPrefixReady(): Promise<PrefixCacheGateReleaseReason> {
    if (this.#released !== null) {
      return Promise.resolve(this.#released);
    }

    return new Promise<PrefixCacheGateReleaseReason>((resolve) => {
      let settled = false;
      const done = (reason: PrefixCacheGateReleaseReason) => {
        if (settled) return;
        settled = true;
        clearTimeout(timerId);
        resolve(reason);
      };
      const timerId = setTimeout(() => {
        done('timeout');
      }, this.#maxWaitMs);
      this.#waiters.push(done);
    });
  }

  #release(reason: PrefixCacheGateReleaseReason): void {
    if (this.#released !== null) return;
    this.#released = reason;
    const pending = this.#waiters.splice(0, this.#waiters.length);
    for (const notify of pending) {
      notify(reason);
    }
  }
}
