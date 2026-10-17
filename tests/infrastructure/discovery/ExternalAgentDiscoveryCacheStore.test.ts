import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import BetterSqlite3 from 'better-sqlite3';
import {
  DEFAULT_DISCOVERY_CACHE_TTL_MS,
  ExternalAgentDiscoveryCacheStore,
  computeDiscoveryCacheKey,
} from '../../../src/infrastructure/discovery/ExternalAgentDiscoveryCacheStore.js';
import type { ExternalAgentDiscoveryCacheEntryInput } from '../../../src/infrastructure/discovery/ExternalAgentDiscoveryCacheStore.js';

const BASE_MS = Date.parse('2026-06-01T12:00:00.000Z');

describe('ExternalAgentDiscoveryCacheStore (discovery P1.b.1)', () => {
  let tempDir: string;
  let dbPath: string;
  let nowMs: number;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-discovery-cache-test-'));
    dbPath = path.join(tempDir, 'discovery-cache.sqlite');
    nowMs = BASE_MS;
  });

  afterEach(() => {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  });

  function makeEntry(overrides: Record<string, unknown> = {}): ExternalAgentDiscoveryCacheEntryInput {
    const entry = {
      fingerprint: 'f'.repeat(64),
      sourceKind: 'local-registry',
      evidence: ['registry file listed the agent profile'],
      rawManifest: { name: 'demo-agent' },
      declaredCapabilities: ['tool.search'],
      path: '/opt/agents/demo-agent.bin',
      mtimeMs: 1_700_000_000_000,
      ...overrides,
    };
    return entry as ExternalAgentDiscoveryCacheEntryInput;
  }

  function makeStore(ttlMs?: number): ExternalAgentDiscoveryCacheStore {
    return new ExternalAgentDiscoveryCacheStore({
      projectRoot: tempDir,
      dbPath,
      now: () => new Date(nowMs),
      ...(ttlMs === undefined ? {} : { ttlMs }),
    });
  }

  it('saves and looks up an entry by path+mtime (hit, no re-probe needed)', () => {
    const store = makeStore();
    const entry = store.save(makeEntry());

    const result = store.lookup(entry.path, entry.mtimeMs);
    expect(result).not.toBeNull();
    expect(result?.stale).toBe(false);
    expect(result?.entry.fingerprint).toBe(entry.fingerprint);
    expect(result?.entry.sourceKind).toBe('local-registry');
    expect(result?.entry.evidence).toEqual(['registry file listed the agent profile']);
    expect(result?.entry.rawManifest).toEqual({ name: 'demo-agent' });
    expect(result?.entry.declaredCapabilities).toEqual(['tool.search']);
    expect(result?.entry.path).toBe('/opt/agents/demo-agent.bin');
    expect(result?.entry.mtimeMs).toBe(1_700_000_000_000);
    expect(result?.entry.cachedAt).toBe(new Date(BASE_MS).toISOString());
    expect(result?.entry.expiresAt).toBe(new Date(BASE_MS + DEFAULT_DISCOVERY_CACHE_TTL_MS).toISOString());

    store.close();
  });

  it('returns null for an unseen path (miss forces a probe)', () => {
    const store = makeStore();
    store.save(makeEntry());
    expect(store.lookup('/never/seen/agent.bin', 1_000)).toBeNull();
    store.close();
  });

  it('expires entries after the TTL and serves stale only when explicitly allowed', () => {
    const store = makeStore();
    const entry = store.save(makeEntry());

    nowMs = BASE_MS + DEFAULT_DISCOVERY_CACHE_TTL_MS - 1;
    expect(store.lookup(entry.path, entry.mtimeMs)?.stale).toBe(false);

    nowMs = BASE_MS + DEFAULT_DISCOVERY_CACHE_TTL_MS + 1;
    expect(store.lookup(entry.path, entry.mtimeMs)).toBeNull();

    // Honest fallback: when sources are offline the stale entry can still
    // be served — but always flagged, never silently.
    const stale = store.lookup(entry.path, entry.mtimeMs, { allowStale: true });
    expect(stale).not.toBeNull();
    expect(stale?.stale).toBe(true);
    expect(stale?.entry.fingerprint).toBe(entry.fingerprint);

    store.close();
  });

  it('honors a custom TTL', () => {
    const store = makeStore(60_000);
    const entry = store.save(makeEntry());
    expect(entry.expiresAt).toBe(new Date(BASE_MS + 60_000).toISOString());

    nowMs = BASE_MS + 59_999;
    expect(store.lookup(entry.path, entry.mtimeMs)?.stale).toBe(false);
    nowMs = BASE_MS + 60_001;
    expect(store.lookup(entry.path, entry.mtimeMs)).toBeNull();
    expect(store.lookup(entry.path, entry.mtimeMs, { allowStale: true })?.stale).toBe(true);

    store.close();
  });

  it('invalidates obsolete rows when the file mtime changed', () => {
    const store = makeStore();
    const entry = store.save(makeEntry({ path: '/opt/agent.bin', mtimeMs: 1_000 }));

    expect(store.lookup('/opt/agent.bin', 2_000)).toBeNull();

    // The old-mtime row was invalidated, not merely ignored.
    const bulk = store.lookupBulk([entry.fingerprint]);
    expect(bulk.hits.size).toBe(0);
    expect(bulk.misses).toContain(entry.fingerprint);

    store.close();
  });

  it('stores the re-probed entry under the new mtime key', () => {
    const store = makeStore();
    store.save(makeEntry({ path: '/opt/agent.bin', mtimeMs: 1_000 }));
    const renewed = store.save(makeEntry({ path: '/opt/agent.bin', mtimeMs: 2_000 }));

    expect(renewed.mtimeMs).toBe(2_000);
    expect(store.lookup('/opt/agent.bin', 2_000)?.entry.mtimeMs).toBe(2_000);

    store.close();
  });

  it('resolves bulk lookups with mixed hits and misses, deduplicating repeated fingerprints', () => {
    const store = makeStore();
    const first = store.save(makeEntry({ fingerprint: '1'.repeat(64), path: '/a.bin', mtimeMs: 1 }));
    const second = store.save(makeEntry({ fingerprint: '2'.repeat(64), path: '/b.bin', mtimeMs: 2 }));
    const unknown = '3'.repeat(64);

    const bulk = store.lookupBulk([first.fingerprint, unknown, second.fingerprint, first.fingerprint]);
    expect(bulk.hits.size).toBe(2);
    expect(bulk.misses).toEqual([unknown]);
    expect(bulk.hits.get(first.fingerprint)?.entry.path).toBe('/a.bin');
    expect(bulk.hits.get(second.fingerprint)?.stale).toBe(false);

    store.close();
  });

  it('resolves the freshest row when a fingerprint was cached at several mtimes', () => {
    const store = makeStore();
    const fingerprint = '7'.repeat(64);
    store.save(makeEntry({ fingerprint, path: '/same.bin', mtimeMs: 10 }));
    nowMs = BASE_MS + 3_600_000;
    store.save(makeEntry({ fingerprint, path: '/same.bin', mtimeMs: 20 }));

    const bulk = store.lookupBulk([fingerprint]);
    expect(bulk.misses).toEqual([]);
    expect(bulk.hits.get(fingerprint)?.entry.mtimeMs).toBe(20);

    store.close();
  });

  it('prunes only expired rows', () => {
    const store = makeStore();
    store.save(makeEntry({ path: '/a.bin', mtimeMs: 1 }));
    nowMs = BASE_MS + 3_600_000;
    store.save(makeEntry({ path: '/b.bin', mtimeMs: 2 }));

    nowMs = BASE_MS + DEFAULT_DISCOVERY_CACHE_TTL_MS + 1;
    expect(store.pruneExpired()).toBe(1);

    expect(store.lookup('/a.bin', 1)).toBeNull();
    const survivor = store.lookup('/b.bin', 2);
    expect(survivor).not.toBeNull();
    expect(survivor?.stale).toBe(false);

    store.close();
  });

  it('computes stable sha-256 keys and throws on invalid inputs', () => {
    expect(computeDiscoveryCacheKey('/a/b.bin', 123)).toBe(computeDiscoveryCacheKey('/a/b.bin', 123));
    expect(computeDiscoveryCacheKey('/a/b.bin', 123)).toMatch(/^[a-f0-9]{64}$/);
    expect(computeDiscoveryCacheKey('/a/b.bin', 123)).not.toBe(computeDiscoveryCacheKey('/a/b.bin', 124));
    expect(computeDiscoveryCacheKey('/a/b.bin', 123)).not.toBe(computeDiscoveryCacheKey('/a/c.bin', 123));
    expect(() => computeDiscoveryCacheKey('', 123)).toThrow();
    expect(() => computeDiscoveryCacheKey('   ', 123)).toThrow();
    expect(() => computeDiscoveryCacheKey('/a/b.bin', Number.NaN)).toThrow();
    expect(() => computeDiscoveryCacheKey('/a/b.bin', Number.POSITIVE_INFINITY)).toThrow();
  });

  it('rejects invalid saves fail-closed without writing anything', () => {
    const store = makeStore();
    const invalid: Array<Record<string, unknown>> = [
      { fingerprint: 'short' },
      { fingerprint: 'Z'.repeat(64) },
      { sourceKind: 'gut-feeling' },
      { evidence: [] },
      { evidence: ['ok', ''] },
      { declaredCapabilities: [''] },
      { path: '   ' },
      { mtimeMs: Number.NaN },
    ];
    for (const overrides of invalid) {
      expect(() => store.save(makeEntry(overrides))).toThrow();
    }
    const bulk = store.lookupBulk([makeEntry().fingerprint]);
    expect(bulk.hits.size).toBe(0);
    expect(bulk.misses).toHaveLength(1);

    store.close();
  });

  it('degrades corrupted rows into logged misses instead of throwing', () => {
    const db = new BetterSqlite3(dbPath);
    const store = new ExternalAgentDiscoveryCacheStore({ db, now: () => new Date(nowMs) });
    const entry = store.save(makeEntry());

    db.exec(`UPDATE external_agent_discovery_cache SET evidence = '{broken json'`);
    expect(store.lookup(entry.path, entry.mtimeMs)).toBeNull();

    db.exec(`UPDATE external_agent_discovery_cache SET evidence = '["receipt"]', source_kind = 'gut-feeling'`);
    expect(store.lookup(entry.path, entry.mtimeMs)).toBeNull();

    db.exec(`UPDATE external_agent_discovery_cache SET source_kind = 'local-registry', mtime_ms = 'not-a-number'`);
    expect(store.lookup(entry.path, entry.mtimeMs)).toBeNull();

    store.close();
  });

  it('keeps 50-way parallel save/lookup traffic corruption-free', async () => {
    const store = makeStore();
    const entries = Array.from({ length: 50 }, (_, index) =>
      makeEntry({
        fingerprint: String(index).padStart(64, '0'),
        path: `/agents/agent-${index}.bin`,
        mtimeMs: 1_000 + index,
      }),
    );

    await Promise.all(entries.map((entry) => Promise.resolve().then(() => store.save(entry))));

    const results = await Promise.all(
      entries.map((entry) => Promise.resolve().then(() => store.lookup(entry.path, entry.mtimeMs))),
    );
    for (let index = 0; index < entries.length; index += 1) {
      expect(results[index]?.stale).toBe(false);
      expect(results[index]?.entry.fingerprint).toBe(entries[index]?.fingerprint);
    }

    const bulk = store.lookupBulk(entries.map((entry) => entry.fingerprint));
    expect(bulk.hits.size).toBe(50);
    expect(bulk.misses).toEqual([]);

    const mixed = await Promise.all([
      ...entries.slice(0, 25).map((entry) => Promise.resolve().then(() => store.lookup(entry.path, entry.mtimeMs))),
      ...Array.from({ length: 25 }, (_, index) =>
        Promise.resolve().then(() => store.lookup(`/unknown/missing-${index}.bin`, 1)),
      ),
    ]);
    expect(mixed.filter((result) => result !== null)).toHaveLength(25);
    expect(mixed.filter((result) => result === null)).toHaveLength(25);

    store.close();
  });

  it('persists entries across close and reopen', () => {
    const first = makeStore();
    const entry = first.save(makeEntry());
    first.close();

    const second = makeStore();
    const result = second.lookup(entry.path, entry.mtimeMs);
    expect(result?.entry.fingerprint).toBe(entry.fingerprint);
    expect(result?.stale).toBe(false);
    second.close();
  });

  it('rejects a non-positive TTL at construction', () => {
    expect(() => makeStore(0)).toThrow();
    expect(() => makeStore(-5)).toThrow();
    expect(() => makeStore(Number.NaN)).toThrow();
  });
});
