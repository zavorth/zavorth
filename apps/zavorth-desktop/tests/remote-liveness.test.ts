// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import {
  RemoteLivenessTracker,
  RemoteRevalidationCoordinator,
  attachPowerResumeRemoteRevalidation,
  ensureHealthyPooledRemoteBackendForDispatch,
  revalidatePooledRemoteBackends,
  revalidateSuspectPooledRemoteBackends,
} from '../electron/bridge/gateway/RemoteLiveness.js';

describe('RemoteLivenessTracker', () => {
  it('counts failures inside the window and resets at the limit', () => {
    let now = 1000;
    const tracker = new RemoteLivenessTracker(3, 60_000, () => now);
    expect(tracker.recordFailure('https://gw.example.com')).toEqual({ failures: 1, shouldReset: false });
    now += 10_000;
    expect(tracker.recordFailure('https://gw.example.com')).toEqual({ failures: 2, shouldReset: false });
    now += 10_000;
    expect(tracker.recordFailure('https://gw.example.com')).toEqual({ failures: 3, shouldReset: true });
    // Consumed: the next failure starts a fresh streak.
    expect(tracker.recordFailure('https://gw.example.com')).toEqual({ failures: 1, shouldReset: false });
  });

  it('expires the streak after the window and clears on success', () => {
    let now = 0;
    const tracker = new RemoteLivenessTracker(3, 60_000, () => now);
    tracker.recordFailure('https://gw.example.com');
    now = 120_000;
    expect(tracker.recordFailure('https://gw.example.com').failures).toBe(1);
    tracker.recordSuccess('https://gw.example.com');
    expect(tracker.recordFailure('https://gw.example.com').failures).toBe(1);
  });

  it('rejects invalid policy configuration', () => {
    expect(() => new RemoteLivenessTracker(0)).toThrow();
    expect(() => new RemoteLivenessTracker(3, 0)).toThrow();
  });
});

describe('RemoteRevalidationCoordinator', () => {
  it('coalesces concurrent runs for the same connection object', async () => {
    const coordinator = new RemoteRevalidationCoordinator();
    const connection = {};
    let runs = 0;
    const task = async () => {
      runs += 1;
      return 'done';
    };
    const [a, b] = await Promise.all([coordinator.run(connection, task), coordinator.run(connection, task)]);
    expect(a).toBe('done');
    expect(b).toBe('done');
    expect(runs).toBe(1);
    // After settlement a new run executes again.
    await coordinator.run(connection, task);
    expect(runs).toBe(2);
  });
});

describe('ensureHealthyPooledRemoteBackendForDispatch', () => {
  it('probes /api/health and returns the cached connection when healthy', async () => {
    const connection = { baseUrl: 'https://gw.example.com', mode: 'remote' };
    const promise = Promise.resolve(connection);
    const probe = vi.fn(async () => undefined);
    const result = await ensureHealthyPooledRemoteBackendForDispatch({
      connectionPromise: promise,
      currentConnectionPromise: () => promise,
      probe,
      reconnect: vi.fn(async () => connection),
      retire: vi.fn(),
    });
    expect(result).toBe(connection);
    expect(probe).toHaveBeenCalledWith(connection, '/api/health', expect.objectContaining({ timeoutMs: expect.any(Number) }));
  });

  it('falls back to /api/status only for a missing health endpoint', async () => {
    const connection = { baseUrl: 'https://gw.example.com', mode: 'remote' };
    const promise = Promise.resolve(connection);
    const probe = vi
      .fn()
      .mockRejectedValueOnce(new Error('404: endpoint is likely missing'))
      .mockResolvedValueOnce(undefined);
    const result = await ensureHealthyPooledRemoteBackendForDispatch({
      connectionPromise: promise,
      currentConnectionPromise: () => promise,
      probe,
      reconnect: vi.fn(async () => connection),
      retire: vi.fn(),
    });
    expect(result).toBe(connection);
    expect(probe).toHaveBeenCalledTimes(2);
  });

  it('retires and reconnects when the health probe really fails', async () => {
    const good = { baseUrl: 'https://gw.example.com', mode: 'remote' };
    const promise = Promise.resolve({ baseUrl: 'https://gw.example.com', mode: 'remote' });
    const retire = vi.fn();
    const reconnect = vi.fn(async () => good);
    const result = await ensureHealthyPooledRemoteBackendForDispatch({
      connectionPromise: promise,
      currentConnectionPromise: () => promise,
      probe: vi.fn(async () => {
        throw new Error('socket hang up');
      }),
      reconnect,
      retire,
    });
    expect(retire).toHaveBeenCalledTimes(1);
    expect(result).toBe(good);
  });
});

describe('revalidatePooledRemoteBackends', () => {
  it('drops only descriptors whose failure streak reaches the limit', async () => {
    const tracker = new RemoteLivenessTracker(2, 60_000);
    const stopBackend = vi.fn();
    const entries = () =>
      new Map([
        ['dead', { process: undefined, remoteBaseUrl: 'https://dead.example.com', connectionPromise: Promise.resolve({ baseUrl: 'https://dead.example.com', mode: 'remote' }) }],
        ['alive', { process: undefined, remoteBaseUrl: 'https://alive.example.com', connectionPromise: Promise.resolve({ baseUrl: 'https://alive.example.com', mode: 'remote' }) }],
      ]);
    const probe = vi.fn(async (connection: { baseUrl?: string }) => {
      if (connection.baseUrl?.includes('dead')) throw new Error('down');
    });
    const first = await revalidatePooledRemoteBackends({ entries: entries(), log: vi.fn(), probe, stopBackend, tracker });
    expect(first.dropped).toEqual([]);
    const second = await revalidatePooledRemoteBackends({ entries: entries(), log: vi.fn(), probe, stopBackend, tracker });
    expect(second.dropped).toEqual(['dead']);
    expect(stopBackend).toHaveBeenCalledWith('dead');
  });
});

describe('revalidateSuspectPooledRemoteBackends', () => {
  it('retires and rebuilds a suspect descriptor after one failed probe; failed retire skips rebuild', async () => {
    const tracker = new RemoteLivenessTracker();
    const entries = new Map([
      ['suspect', { process: undefined, remoteBaseUrl: 'https://gw.example.com', connectionPromise: Promise.resolve({ baseUrl: 'https://gw.example.com', mode: 'remote' }) }],
      ['stuck', { process: undefined, remoteBaseUrl: 'https://stuck.example.com', connectionPromise: Promise.resolve({ baseUrl: 'https://stuck.example.com', mode: 'remote' }) }],
    ]);
    const retire = vi.fn(async (key: string) => {
      if (key === 'stuck') throw new Error('cannot retire');
    });
    const rebuild = vi.fn(async () => undefined);
    const result = await revalidateSuspectPooledRemoteBackends({
      entries,
      log: vi.fn(),
      probe: vi.fn(async () => {
        throw new Error('down after resume');
      }),
      rebuild,
      retire,
      tracker,
    });
    expect(result.retired).toEqual(['suspect']);
    expect(result.rebuilt).toEqual(['suspect']);
    expect(rebuild).toHaveBeenCalledTimes(1);
  });
});

describe('attachPowerResumeRemoteRevalidation', () => {
  it('holds off duplicate sweeps inside the wake window', async () => {
    let now = 10_000;
    const listeners = new Map<string, () => void>();
    const powerMonitor = {
      on: (event: string, listener: () => void) => {
        listeners.set(event, listener);
      },
    };
    const revalidate = vi.fn(async () => undefined);
    const trigger = attachPowerResumeRemoteRevalidation({
      log: vi.fn(),
      now: () => now,
      powerMonitor,
      revalidate,
    });

    listeners.get('resume')?.();
    await Promise.resolve();
    now += 1_000;
    listeners.get('unlock-screen')?.();
    await Promise.resolve();
    expect(revalidate).toHaveBeenCalledTimes(1);

    now += 20_000;
    await trigger();
    expect(revalidate).toHaveBeenCalledTimes(2);
  });
});
