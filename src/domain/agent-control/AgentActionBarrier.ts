/**
 * AgentActionBarrier — process-level mutual exclusion for Take the Wheel.
 *
 * Port of the OpenBot action-barrier pattern (48 lines, zero external deps):
 * synchronous admission gated on turn ownership + asynchronous drain of
 * in-flight actions before ownership transfer completes. When the human
 * takes the wheel, the barrier guarantees that no agent action is mid-flight
 * during the takeover window.
 */

import type { TurnControlStore } from './types.js';

export class AgentActionBarrier {
  private inFlight = 0;
  private readonly drainWaiters: Array<() => void> = [];

  constructor(private readonly store: Pick<TurnControlStore, 'getOwner'>) {}

  /**
   * Synchronous admission: returns true only when the current owner is
   * 'agent'. Agent code must call admit() before executing an action and
   * release() after; actions submitted while the human is driving are
   * summarily refused (fail-closed).
   */
  async admit(): Promise<boolean> {
    if ((await this.store.getOwner('default')) !== 'agent') return false;
    this.inFlight += 1;
    return true;
  }

  /** Release an admitted action slot; resolves drain waiters when drained. */
  release(): void {
    this.inFlight = Math.max(0, this.inFlight - 1);
    if (this.inFlight === 0) {
      for (const resolve of this.drainWaiters) resolve();
      this.drainWaiters.length = 0;
    }
  }

  /**
   * Resolves when all in-flight actions have been released. Used by
   * takeWheel() to guarantee a clean handover boundary.
   */
  async drain(): Promise<void> {
    if (this.inFlight === 0) return;
    return new Promise<void>((resolve) => {
      this.drainWaiters.push(resolve);
    });
  }
}
