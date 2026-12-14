/**
 * Power-activity refcount.
 *
 * Long-running, sleep-sensitive activities (voice capture, a live tunnel)
 * acquire a token while they run. When the machine sleeps the display
 * (`display-sleep`/`suspend`/`lock-screen`), `notifySleep` fires the sleep
 * listeners once — but only while at least one activity is held, so an
 * idle app does no churn. `notifyResume` re-arms the one-shot and fires
 * resume listeners. The release function returned by `acquire` is
 * idempotent.
 */

export type PowerActivityListener = () => void;

export interface PowerActivityRefcount {
  /** Hold one activity under `token`; returns its release function. */
  acquire: (token: string) => () => void;
  readonly activeCount: number;
  readonly isActive: boolean;
  onSleep: (listener: PowerActivityListener) => () => void;
  onResume: (listener: PowerActivityListener) => () => void;
  notifySleep: () => void;
  notifyResume: () => void;
}

class PowerActivityRefcountImpl implements PowerActivityRefcount {
  readonly #tokens = new Map<string, number>();
  readonly #sleepListeners = new Set<PowerActivityListener>();
  readonly #resumeListeners = new Set<PowerActivityListener>();
  #sleepFired = false;

  acquire(token: string): () => void {
    this.#tokens.set(token, (this.#tokens.get(token) ?? 0) + 1);
    let released = false;

    return () => {
      if (released) {
        return;
      }
      released = true;
      const current = this.#tokens.get(token) ?? 0;

      if (current <= 1) {
        this.#tokens.delete(token);
      } else {
        this.#tokens.set(token, current - 1);
      }
    };
  }

  get activeCount(): number {
    let total = 0;
    for (const count of this.#tokens.values()) {
      total += count;
    }
    return total;
  }

  get isActive(): boolean {
    return this.activeCount > 0;
  }

  onSleep(listener: PowerActivityListener): () => void {
    this.#sleepListeners.add(listener);
    return () => {
      this.#sleepListeners.delete(listener);
    };
  }

  onResume(listener: PowerActivityListener): () => void {
    this.#resumeListeners.add(listener);
    return () => {
      this.#resumeListeners.delete(listener);
    };
  }

  notifySleep(): void {
    if (this.#sleepFired || !this.isActive) {
      return;
    }
    this.#sleepFired = true;

    for (const listener of [...this.#sleepListeners]) {
      listener();
    }
  }

  notifyResume(): void {
    this.#sleepFired = false;

    for (const listener of [...this.#resumeListeners]) {
      listener();
    }
  }
}

export function createPowerActivityRefcount(): PowerActivityRefcount {
  return new PowerActivityRefcountImpl();
}
