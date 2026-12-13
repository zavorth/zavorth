import crypto from 'node:crypto';

export interface SshConfigFingerprintInput {
  readonly host?: string;
  readonly user?: string;
  readonly port?: number;
  readonly keyPath?: string;
  readonly remoteZavorthPath?: string;
  readonly remoteProfile?: string;
  readonly effectiveConfigFingerprint?: string;
}

export class SshBootstrapSupersededError extends Error {
  readonly kind = 'superseded' as const;

  constructor(message: string) {
    super(message);
    this.name = 'SshBootstrapSupersededError';
  }
}

export interface SshBootstrapLease {
  readonly signal: AbortSignal;
  onForceCleanup(cleanup: () => Promise<unknown> | unknown): () => boolean;
  isCurrent(): boolean;
  assertCurrent(): void;
}

export function sshConfigFingerprint(scope: string, config: SshConfigFingerprintInput): string {
  const parts = [
    scope,
    config.host,
    config.user,
    config.port,
    config.keyPath,
    config.remoteZavorthPath,
    config.remoteProfile,
    config.effectiveConfigFingerprint,
  ];

  return crypto
    .createHash('sha256')
    .update(JSON.stringify(parts.map((value) => value ?? '')))
    .digest('hex');
}

interface BootstrapEntry {
  controller: AbortController;
  fingerprint: string;
  forceCleanups: Set<() => Promise<unknown> | unknown>;
  generation: number;
  promise: Promise<unknown>;
  scope: string;
}

export interface SshBootstrapCoordinator {
  start<T>(scope: string, fingerprint: string, run: (lease: SshBootstrapLease) => Promise<T>): Promise<T>;
  cancel(scope: string): void;
  cancelAll(): void;
  cancelAndWait(scope: string, afterCancel?: () => Promise<void>): Promise<void>;
  forceCleanupAll(): Promise<void>;
  promises(): Promise<unknown>[];
  shutdown(): void;
}

/**
 * Per-scope SSH bootstrap coordinator: a newer dial supersedes the pending
 * one (same fingerprint reuses it), cancellation drains through force
 * cleanups plus a composed barrier so a replacement start cannot publish
 * before the old scope is gone, and shutdown is terminal.
 */
export function createBootstrapCoordinator(): SshBootstrapCoordinator {
  const active = new Set<BootstrapEntry>();
  const pending = new Map<string, BootstrapEntry>();
  const generations = new Map<string, number>();
  const drains = new Map<string, Promise<void>>();
  let shutdownRequested = false;

  function start<T>(scope: string, fingerprint: string, run: (lease: SshBootstrapLease) => Promise<T>): Promise<T> {
    if (shutdownRequested) {
      return Promise.reject(new SshBootstrapSupersededError('SSH bootstrap was cancelled because Desktop is quitting.'));
    }

    const current = pending.get(scope);

    if (current?.fingerprint === fingerprint) {
      return current.promise as Promise<T>;
    }

    current?.controller.abort();

    const generation = (generations.get(scope) ?? 0) + 1;
    generations.set(scope, generation);
    const controller = new AbortController();
    const forceCleanups = new Set<() => Promise<unknown> | unknown>();

    const lease: SshBootstrapLease = {
      signal: controller.signal,
      onForceCleanup(cleanup) {
        forceCleanups.add(cleanup);
        return () => forceCleanups.delete(cleanup);
      },
      isCurrent() {
        return !controller.signal.aborted && generations.get(scope) === generation;
      },
      assertCurrent() {
        if (!this.isCurrent()) {
          throw new SshBootstrapSupersededError('SSH bootstrap was superseded by newer connection settings.');
        }
      },
    };

    const drain = drains.get(scope) ?? Promise.resolve();
    const predecessor = current ? Promise.allSettled([current.promise, drain]) : drain;
    const entry: BootstrapEntry = {
      controller,
      fingerprint,
      forceCleanups,
      generation,
      promise: Promise.resolve() as Promise<unknown>,
      scope,
    };

    const promise = predecessor
      .then(() => {
        lease.assertCurrent();
        return run(lease);
      })
      .finally(() => {
        forceCleanups.clear();
        active.delete(entry);

        if (pending.get(scope)?.generation === generation) {
          pending.delete(scope);
        }
      });

    entry.promise = promise;
    active.add(entry);
    pending.set(scope, entry);

    return promise;
  }

  function cancel(scope: string): void {
    pending.get(scope)?.controller.abort();
  }

  async function cancelAndWait(scope: string, afterCancel?: () => Promise<void>): Promise<void> {
    let release: () => void = () => undefined;

    const own = new Promise<void>((resolve) => {
      release = resolve;
    });
    // Compose with any drain already in flight for this scope: start() must
    // wait for every active teardown, and the map entry clears only once
    // the composed barrier settles. Drain barriers never reject.
    const prior = drains.get(scope);
    const barrier = prior ? prior.then(() => own) : own;

    drains.set(scope, barrier);
    void barrier.finally(() => {
      if (drains.get(scope) === barrier) {
        drains.delete(scope);
      }
    });
    const entries = [...active].filter((entry) => entry.scope === scope);

    for (const entry of entries) {
      entry.controller.abort();
    }

    try {
      // Cancellation alone only invalidates the lease; it does not interrupt
      // a child process blocked in SSH connect. Close registered resources
      // first so rollback settles promptly while the drain barrier still
      // prevents stale resurrection.
      await Promise.allSettled(entries.flatMap((entry) => [...entry.forceCleanups]).map((cleanup) => cleanup()));
      await Promise.allSettled(entries.map((entry) => entry.promise));
      // Keep the drain up through caller teardown so a replacement start()
      // cannot publish before the old scope is gone.
      if (afterCancel) {
        await afterCancel();
      }
    } finally {
      release();
    }

    // "Cancel and wait" means the scope is drained: wait for the composed
    // barrier, not just our own segment.
    await barrier;
  }

  function cancelAll(): void {
    for (const entry of active) {
      entry.controller.abort();
    }
  }

  function shutdown(): void {
    // Terminal: reconnect callbacks during a prevented first quit must not
    // spawn a replacement serve for an app that is already leaving.
    shutdownRequested = true;
    cancelAll();
  }

  async function forceCleanupAll(): Promise<void> {
    const cleanups = [...active].flatMap((entry) => [...entry.forceCleanups]);
    await Promise.allSettled(cleanups.map((cleanup) => cleanup()));
  }

  function promises(): Promise<unknown>[] {
    return [...active].map((entry) => entry.promise);
  }

  return { cancel, cancelAll, cancelAndWait, forceCleanupAll, promises, shutdown, start };
}
