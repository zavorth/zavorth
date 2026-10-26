import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import BetterSqlite3 from 'better-sqlite3';
import { SqliteFtsMemoryBackend } from '../../src/domain/memory/infrastructure/persistence/SqliteFtsMemoryAdapter.js';

const BASE_MS = Date.parse('2026-09-29T12:00:00.000Z');

function dropTablesExternally(dbPath: string, ...tables: string[]): void {
  const external = new BetterSqlite3(dbPath);
  try {
    for (const table of tables) {
      external.exec(`DROP TABLE IF EXISTS ${table};`);
    }
  } finally {
    external.close();
  }
}

describe('SqliteFtsMemoryBackend self-healing and honest recall', () => {
  let dir: string;
  let currentMs: number;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-fts-heal-'));
    currentMs = BASE_MS;
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  function openBackend(dbPath: string): SqliteFtsMemoryBackend {
    return new SqliteFtsMemoryBackend({
      dbPath,
      now: () => new Date(currentMs),
      atRestEncryptionKey: 'unit-test-at-rest-key',
    });
  }

  it('indexes and recalls short CJK terms through bigram tokens', () => {
    const backend = openBackend(':memory:');
    backend.write({ text: '数据库迁移计划完成' });
    backend.write({ text: 'database migration finished' });

    const cjk = backend.query({ query: '迁移' });
    expect(cjk.results.length).toBeGreaterThan(0);
    expect(cjk.receipt.status).toBe('applied');

    const western = backend.query({ query: 'database' });
    expect(western.results.length).toBeGreaterThan(0);
    backend.close();
  });

  it('self-heals a corrupted index and still serves recall', () => {
    const dbPath = path.join(dir, 'fts.sqlite');
    const backend = openBackend(dbPath);
    backend.write({ text: 'operator prefers dark mode' });

    dropTablesExternally(dbPath, 'zavorth_fts_index');

    const healed = backend.query({ query: 'dark' });
    expect(healed.results.length).toBeGreaterThan(0);
    expect(healed.receipt.status).toBe('applied');
    expect(healed.receipt.reason).toContain('corrupted');

    const health = backend.ftsHealth();
    expect(health.rebuilds).toBe(1);
    expect(health.indexStatus).toBe('ok');
    backend.close();
  });

  it('cooldown guards rebuild storms and still serves via LIKE fallback', () => {
    const dbPath = path.join(dir, 'fts.sqlite');
    const backend = openBackend(dbPath);
    backend.write({ text: 'operator prefers dark mode' });

    dropTablesExternally(dbPath, 'zavorth_fts_index');
    const first = backend.query({ query: 'dark' });
    expect(first.receipt.status).toBe('applied');
    expect(backend.ftsHealth().rebuilds).toBe(1);

    dropTablesExternally(dbPath, 'zavorth_fts_index');
    const second = backend.query({ query: 'dark' });
    expect(second.receipt.status).toBe('applied');
    expect(second.receipt.reason).toContain('cooldown');
    expect(backend.ftsHealth().rebuilds).toBe(1);

    currentMs += 61_000;
    dropTablesExternally(dbPath, 'zavorth_fts_index');
    const third = backend.query({ query: 'dark' });
    expect(third.receipt.status).toBe('applied');
    expect(backend.ftsHealth().rebuilds).toBe(2);
    backend.close();
  });

  it('reports blocked honestly when the store itself is unreadable', () => {
    const dbPath = path.join(dir, 'fts.sqlite');
    const backend = openBackend(dbPath);
    backend.write({ text: 'operator prefers dark mode' });

    dropTablesExternally(dbPath, 'zavorth_fts_index', 'zavorth_fts_records');

    const broken = backend.query({ query: 'dark' });
    expect(broken.results).toEqual([]);
    expect(broken.receipt.status).toBe('blocked');
    expect(broken.receipt.reason).toContain('unreadable');
    expect(backend.ftsHealth().indexStatus).toBe('degraded');
    backend.close();
  });

  it('re-derives vaults on rebuild so old rows gain bigram tokens', () => {
    const dbPath = path.join(dir, 'fts.sqlite');
    const backend = openBackend(dbPath);
    backend.write({ text: '数据库迁移计划完成' });

    // Simulate a pre-bigram vault: collapse the stored vault to a single giant token.
    const external = new BetterSqlite3(dbPath);
    external.prepare("UPDATE zavorth_fts_records SET token_vault = 'stale' ").run();
    external.close();

    dropTablesExternally(dbPath, 'zavorth_fts_index');
    const healed = backend.query({ query: '迁移' });
    expect(healed.results.length).toBeGreaterThan(0);
    backend.close();
  });
});
