import {
  createDefaultBrowserRuntimeConfig,
  type BrowserRuntimeConfig,
} from '../../../src/domain/browser/BrowserRuntimeContract.js';
import {
  decideBrowserEvictions,
  type BrowserSessionSnapshot,
} from '../../../src/domain/browser/BrowserRuntimeEviction.js';

function config(overrides: Partial<BrowserRuntimeConfig> = {}): BrowserRuntimeConfig {
  return {
    ...createDefaultBrowserRuntimeConfig('C:/zavorth'),
    recentGraceMs: 0,
    ...overrides,
  };
}

function session(
  sessionId: string,
  lastUsedAt: number,
  overrides: Partial<BrowserSessionSnapshot> = {},
): BrowserSessionSnapshot {
  return {
    sessionId,
    launchedAt: lastUsedAt,
    lastUsedAt,
    launching: false,
    humanControlled: false,
    ...overrides,
  };
}

describe('decideBrowserEvictions', () => {
  it('evicts the least recently used session when over capacity', () => {
    const decisions = decideBrowserEvictions(
      [session('a', 1000), session('b', 2000), session('c', 3000)],
      config({ maxLiveBrowsers: 2, idleTimeoutMs: 100_000 }),
      { now: 10_000 },
    );

    expect(decisions).toEqual([{ reason: 'capacity', sessionIds: ['a'] }]);
  });

  it('evicts every idle session and then re-checks capacity', () => {
    const decisions = decideBrowserEvictions(
      [session('a', 1000), session('b', 1500), session('c', 9000), session('d', 9500)],
      config({ maxLiveBrowsers: 2, idleTimeoutMs: 1000 }),
      { now: 10_000 },
    );

    expect(decisions).toEqual([{ reason: 'idle', sessionIds: ['a', 'b', 'c'] }]);
  });

  it('closes at most one session under memory pressure', () => {
    const decisions = decideBrowserEvictions(
      [session('a', 1000), session('b', 2000)],
      config({ maxLiveBrowsers: 3, idleTimeoutMs: 100_000, memoryPressureMb: 500 }),
      { now: 10_000, freeMemoryMb: 100 },
    );

    expect(decisions).toEqual([{ reason: 'memory-pressure', sessionIds: ['a'] }]);
  });

  it('never evicts launching, human-controlled, spared, or recently used sessions', () => {
    const decisions = decideBrowserEvictions(
      [
        session('launching', 1000, { launching: true }),
        session('human', 1000, { humanControlled: true }),
        session('spared', 1000),
        session('recent', 9990),
      ],
      config({
        maxLiveBrowsers: 1,
        idleTimeoutMs: 1000,
        memoryPressureMb: 500,
        spareSessionIds: ['spared'],
        recentGraceMs: 100,
      }),
      { now: 10_000, freeMemoryMb: 0 },
    );

    expect(decisions).toEqual([]);
  });

  it('reserves a slot for the session about to launch', () => {
    const decisions = decideBrowserEvictions(
      [session('a', 1000), session('b', 2000)],
      config({ maxLiveBrowsers: 2, idleTimeoutMs: 100_000 }),
      { now: 10_000, reserveSlots: 1 },
    );

    expect(decisions).toEqual([{ reason: 'capacity', sessionIds: ['a'] }]);
  });

  it('evicts oldest first when more than one session must go', () => {
    const decisions = decideBrowserEvictions(
      [session('a', 1000), session('b', 2000), session('c', 3000)],
      config({ maxLiveBrowsers: 1, idleTimeoutMs: 100_000 }),
      { now: 10_000 },
    );

    expect(decisions).toEqual([{ reason: 'capacity', sessionIds: ['a', 'b'] }]);
  });
});
