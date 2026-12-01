import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BackendPoolManager,
  BackgroundSlotRetryBackoff,
  BackgroundSlotRetryDeferredError,
  LocalBackendQueueFullError,
  LocalBackendSlotWaitTimeoutError,
  LocalBackendSpawnCoordinator,
  POOL_KEEPALIVE_FRESH_MS,
  POOL_LIMITS_BOUNDS,
  POOL_LIMITS_DEFAULTS,
  POOL_LIMITS_MIN,
  clampPoolLimits,
  createBackendPoolManager,
  createPoolStopper,
  evictPoolEntries,
  isBackgroundSlotRetryDeferred,
  isBackgroundSlotWaitTimeout,
  parsePoolLimits,
  poolTouchKeys,
  readPoolKeepaliveFreshMsFromEnv,
  readPoolLimitsFromEnv,
  releaseLocalBackendSlotAfterExit,
  selectPoolEvictions,
} from '../electron/bridge/BackendPoolManager.js';

function deferred<T = void>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

const flush = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

describe('BackendPoolManager §7.22 legacy parity', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('matches legacy defaults (3 backends, 600_000ms) and clamps [1..64] and [60_000..7d]', () => {
    expect(POOL_LIMITS_DEFAULTS).toEqual({ maxBackends: 3, idleMs: 600_000 });
    expect(POOL_LIMITS_MIN).toEqual({ maxBackends: 1, idleMs: 60_000 });
    expect(POOL_LIMITS_BOUNDS).toEqual({
      maxBackendsMax: 64,
      idleMsMax: 7 * 24 * 60 * 60_000,
    });

    expect(clampPoolLimits({})).toEqual({ maxBackends: 3, idleMs: 600_000 });
    expect(clampPoolLimits({ maxBackends: 0, idleMs: 1_000 })).toEqual({
      maxBackends: 1,
      idleMs: 60_000,
    });
    expect(clampPoolLimits({ maxBackends: 999, idleMs: 9_999_999_999 })).toEqual({
      maxBackends: 64,
      idleMs: 7 * 24 * 60 * 60_000,
    });
    expect(clampPoolLimits({ maxBackends: 4.9, idleMs: 120_000.8 })).toEqual({
      maxBackends: 4,
      idleMs: 120_000,
    });

    expect(parsePoolLimits(null)).toEqual(POOL_LIMITS_DEFAULTS);
    expect(parsePoolLimits('{bad json')).toEqual(POOL_LIMITS_DEFAULTS);
    expect(parsePoolLimits(JSON.stringify({ maxBackends: 'bad', idleMs: null }))).toEqual(
      POOL_LIMITS_DEFAULTS,
    );
    expect(parsePoolLimits(JSON.stringify({ maxBackends: 100, idleMs: 5_000 }))).toEqual({
      maxBackends: 64,
      idleMs: 60_000,
    });

    expect(
      readPoolLimitsFromEnv({
        ZAVORTH_DESKTOP_POOL_MAX: '5',
        ZAVORTH_DESKTOP_POOL_IDLE_MS: '120000',
      }),
    ).toEqual({ maxBackends: 5, idleMs: 120_000 });
    expect(readPoolKeepaliveFreshMsFromEnv({ ZAVORTH_DESKTOP_POOL_KEEPALIVE_FRESH_MS: '250' })).toBe(250);
    expect(readPoolKeepaliveFreshMsFromEnv({ ZAVORTH_DESKTOP_POOL_KEEPALIVE_FRESH_MS: '0' })).toBe(0);
    expect(readPoolKeepaliveFreshMsFromEnv({ ZAVORTH_DESKTOP_POOL_KEEPALIVE_FRESH_MS: '-1' })).toBeUndefined();
    expect(readPoolKeepaliveFreshMsFromEnv({ ZAVORTH_DESKTOP_POOL_KEEPALIVE_FRESH_MS: 'invalid' })).toBeUndefined();
  });

  it('reserves spawn leases synchronously before first await and bounds concurrent local starts', async () => {
    const coordinator = new LocalBackendSpawnCoordinator(3);

    // Three synchronous requests in the same tick immediately consume all 3 slots.
    const r1 = coordinator.request('p1');
    const r2 = coordinator.request('p2');
    const r3 = coordinator.request('p3');
    const r4 = coordinator.request('p4');

    expect(coordinator.activeCount).toBe(3);
    expect(coordinator.queuedCount).toBe(1);
    expect(r1.queued).toBe(false);
    expect(r2.queued).toBe(false);
    expect(r3.queued).toBe(false);
    expect(r4.queued).toBe(true);

    const rel1 = await r1.acquired;
    const rel2 = await r2.acquired;
    const rel3 = await r3.acquired;
    rel1();

    const rel4 = await r4.acquired;
    expect(coordinator.queuedCount).toBe(0);
    expect(coordinator.activeCount).toBe(3);

    rel2();
    rel3();
    rel4();
    expect(coordinator.activeCount).toBe(0);
  });

  it('rejects excess requests cleanly when bounded queue capacity is reached', async () => {
    const coordinator = new LocalBackendSpawnCoordinator(1, { maxQueueSize: 2 });
    const releaseActive = await coordinator.acquire('active');
    const q1 = coordinator.request('q1');
    const q2 = coordinator.request('q2');
    const overflow = coordinator.request('overflow');

    expect(coordinator.queuedCount).toBe(2);
    await expect(overflow.acquired).rejects.toBeInstanceOf(LocalBackendQueueFullError);

    q1.cancel();
    q2.cancel();
    await q1.acquired.catch(() => undefined);
    await q2.acquired.catch(() => undefined);
    releaseActive();
    expect(coordinator.activeCount).toBe(0);
  });

  it('reserves a foreground slot ahead of background hydration queue and supports promotion', async () => {
    const coordinator = new LocalBackendSpawnCoordinator(3);
    const bg1 = await coordinator.request('bg-1', { priority: 'background' }).acquired;
    const bg2 = await coordinator.request('bg-2', { priority: 'background' }).acquired;
    const bgQueued = coordinator.request('bg-3', { priority: 'background' });

    expect(coordinator.activeCount).toBe(2);
    expect(bgQueued.queued).toBe(true);

    // Foreground request immediately takes the reserved 3rd slot ahead of bg-3.
    const fg = coordinator.request('fg-user', { priority: 'foreground' });
    expect(fg.queued).toBe(false);
    const releaseFg = await fg.acquired;
    expect(coordinator.activeCount).toBe(3);

    releaseFg();
    // Promote bg-3 to foreground so it can occupy the 3rd slot while bg-1 & bg-2 run.
    expect(bgQueued.promote('foreground')).toBe(true);
    const releaseBg3 = await bgQueued.acquired;

    bg1();
    bg2();
    releaseBg3();
    expect(coordinator.activeCount).toBe(0);
  });

  it('supports background slot timeout distinction, backoff, and exit-coupled slot release', async () => {
    const coordinator = new LocalBackendSpawnCoordinator(1);
    const releaseFirst = await coordinator.acquire('first');

    const bgTimeout = coordinator.request('bg', { priority: 'background', timeoutMs: 10 });
    await expect(bgTimeout.acquired).rejects.toSatisfy((err: unknown) =>
      isBackgroundSlotWaitTimeout(err) && err instanceof LocalBackendSlotWaitTimeoutError,
    );

    const exitGate = deferred();
    const cleanupPromise = releaseLocalBackendSlotAfterExit(releaseFirst, () => exitGate.promise);
    const successor = coordinator.acquire('next');
    let entered = false;
    void successor.then(() => {
      entered = true;
    });

    await flush();
    expect(entered).toBe(false);
    exitGate.resolve();
    await cleanupPromise;
    const releaseSuccessor = await successor;
    expect(entered).toBe(true);
    releaseSuccessor();

    const backoff = new BackgroundSlotRetryBackoff({ baseDelayMs: 1_000, maxDelayMs: 4_000 });
    expect(backoff.canAttempt('p', 0)).toBe(true);
    expect(backoff.recordFailure('p', 0)).toBe(1_000);
    expect(backoff.canAttempt('p', 999)).toBe(false);
    expect(backoff.canAttempt('p', 1_000)).toBe(true);
    backoff.clear('p');
    expect(backoff.canAttempt('p', 1_000)).toBe(true);
  });

  it('excludes process-less remote descriptors from LRU cap and spares keepalive-fresh backends', async () => {
    const now = 1_000_000;
    const entries: Array<[string, { process: unknown; lastActiveAt: number }]> = [
      ['local-stale', { process: { pid: 1 }, lastActiveAt: now - (POOL_KEEPALIVE_FRESH_MS + 10_000) }],
      ['local-fresh', { process: { pid: 2 }, lastActiveAt: now - 30_000 }],
      ['conn:remote::r1', { process: null, lastActiveAt: now - 900_000 }],
      ['conn:remote::r2', { process: null, lastActiveAt: now - 900_000 }],
      ['conn:remote::r3', { process: null, lastActiveAt: now - 900_000 }],
    ];

    // 2 spawned + 3 descriptors, keep=2 -> 0 evictions.
    expect(selectPoolEvictions(entries, 2, now, POOL_KEEPALIVE_FRESH_MS)).toEqual([]);

    // keep=1 -> only 'local-stale' is evicted; 'local-fresh' and remote descriptors are untouched.
    const stopped: string[] = [];
    const evicted = await evictPoolEntries(entries, 1, now, POOL_KEEPALIVE_FRESH_MS, async (k) => {
      stopped.push(k);
    });
    expect(evicted).toEqual(['local-stale']);
    expect(stopped).toEqual(['local-stale']);
  });

  it('deduplicates concurrent stops and touches delegated local registry scopes', async () => {
    expect(poolTouchKeys('conn:local::research')).toEqual(['conn:local::research', 'research']);
    expect(poolTouchKeys('conn:remote::research')).toEqual(['conn:remote::research']);

    const pool = new Map<string, { process?: { id: string } | null }>([
      ['alpha', { process: { id: 'p-alpha' } }],
      ['remote', { process: null }],
    ]);
    const stopCalls: string[] = [];
    const exitGate = deferred();
    const stopper = createPoolStopper({
      pool,
      stopChild: (child) => {
        if (child) stopCalls.push(child.id);
      },
      waitForExit: async () => {
        await exitGate.promise;
      },
    });

    const p1 = stopper.stop('alpha');
    const p2 = stopper.stop('alpha');
    expect(p1).toBe(p2);
    expect(pool.has('alpha')).toBe(false);
    expect(stopper.hasPending()).toBe(true);

    exitGate.resolve();
    await p1;
    expect(stopCalls).toEqual(['p-alpha']);
    // Remote descriptor with process: null does not count as pending local child.
    expect(stopper.hasPending()).toBe(false);
  });

  it('integrates live limits, background backoff, remote descriptors, LRU eviction, and idle reaping in BackendPoolManager', async () => {
    let now = 1_000_000;
    const stopped: string[] = [];
    const manager = createBackendPoolManager<{ pid: number }>({
      initialLimits: { maxBackends: 2, idleMs: 60_000 },
      slotWaitTimeoutMs: 15,
      now: () => now,
      stopChild: (proc) => {
        if (proc) stopped.push(`pid:${proc.pid}`);
      },
    });

    try {
      // Register remote descriptors (must not consume slots or trigger local eviction).
      manager.registerRemoteDescriptor('conn:cloud::a', { url: 'wss://cloud-a' }, now);
      manager.registerRemoteDescriptor('conn:cloud::b', { url: 'wss://cloud-b' }, now);
      expect(manager.getStatus().activeSlots).toBe(0);
      expect(manager.getStatus().descriptorCount).toBe(2);

      // Acquire foreground & background slots up to cap=2.
      const releaseA = await manager.acquireLocalSlot('a', 'foreground');
      manager.registerSpawnedBackend('a', {
        process: { pid: 101 },
        releaseSlot: releaseA,
        lastActiveAt: now - 300_000,
      });

      const releaseB = await manager.acquireLocalSlot('b', 'foreground');
      manager.registerSpawnedBackend('b', {
        process: { pid: 102 },
        releaseSlot: releaseB,
        lastActiveAt: now - 10_000,
      });

      // Background request times out and triggers backoff.
      await expect(manager.acquireLocalSlot('bg-sat', 'background')).rejects.toSatisfy((e: unknown) =>
        isBackgroundSlotWaitTimeout(e),
      );
      await expect(manager.acquireLocalSlot('bg-sat', 'background')).rejects.toSatisfy(
        (e: unknown) =>
          isBackgroundSlotRetryDeferred(e) && e instanceof BackgroundSlotRetryDeferredError,
      );

      // Lower maxBackends to 1 -> LRU evicts stale 'a' (300s idle > 4m keepalive) and spares fresh 'b'.
      const nextLimits = manager.setLimits({ maxBackends: 1 });
      expect(nextLimits).toEqual({ maxBackends: 1, idleMs: 60_000 });
      await flush();
      expect(stopped).toEqual(['pid:101']);
      expect(manager.getEntry('a')).toBeUndefined();
      expect(manager.getEntry('b')).toBeDefined();

      // Advance clock past idleMs -> reapIdle stops remaining backend 'b' and stale descriptors.
      now += 70_000;
      const reaped = await manager.reapIdle(now);
      expect(reaped).toContain('b');
      expect(reaped).toContain('conn:cloud::a');
      expect(stopped).toEqual(['pid:101', 'pid:102']);
      expect(manager.getStatus().activeSlots).toBe(0);
    } finally {
      await manager.dispose();
    }
  });
});
