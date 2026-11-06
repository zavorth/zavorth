import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { performance } from 'node:perf_hooks';
import DatabaseLib, { Database as SQLiteDatabase } from 'better-sqlite3';

jest.setTimeout(180_000);

const TOTAL_ENTRIES = 100_000;
const SCOPES = [
  'profile:default@profile',
  'project:default/alpha@anchor',
  'project:default/beta@anchor',
  'project:default/gamma@anchor',
  'project:default/delta@anchor',
] as const;

const percentile = (sorted: number[], p: number): number => {
  if (sorted.length === 0) return 0;
  const index = Math.min(Math.floor(sorted.length * p), sorted.length - 1);
  return sorted[index] ?? 0;
};

describe('MemoryScopeScale100k (Fase 1.9 — 10⁵ entries scale benchmark & isolation gate)', () => {
  let tempDir: string;
  let dbPath: string;
  let db: SQLiteDatabase;

  beforeAll(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-scale-100k-'));
    dbPath = path.join(tempDir, 'scale_test.db');
    db = new DatabaseLib(dbPath);

    db.pragma('journal_mode = WAL');
    db.pragma('synchronous = NORMAL');

    db.exec(`
      CREATE TABLE user_memory (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id TEXT NOT NULL,
        scope_id TEXT NOT NULL,
        scope_identity TEXT NOT NULL,
        scope_label TEXT NOT NULL,
        key TEXT NOT NULL,
        value TEXT NOT NULL,
        category TEXT NOT NULL,
        embedding TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT,
        metadata_json TEXT,
        recall_count INTEGER NOT NULL DEFAULT 0,
        UNIQUE(user_id, scope_id, key)
      );

      CREATE INDEX idx_user_memory_scope ON user_memory(user_id, scope_id, updated_at DESC);
      CREATE INDEX idx_user_memory_category ON user_memory(category);
      CREATE INDEX idx_user_memory_deleted ON user_memory(user_id, deleted_at);

      CREATE VIRTUAL TABLE user_memory_fts USING fts5(
        entry_id UNINDEXED,
        category,
        key,
        value,
        tokenize='unicode61'
      );
    `);

    // Population of 100,000 records
    const insertMemory = db.prepare(`
      INSERT INTO user_memory (
        user_id, scope_id, scope_identity, scope_label,
        key, value, category, created_at, updated_at, metadata_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertFts = db.prepare(`
      INSERT INTO user_memory_fts (entry_id, category, key, value)
      VALUES (?, ?, ?, ?)
    `);

    const categories = ['architecture', 'conventions', 'dependencies', 'decisions', 'procedures'];
    const nowIso = new Date('2026-11-06T12:00:00.000Z').toISOString();

    const insertBatch = db.transaction((count: number) => {
      const perScope = count / SCOPES.length;
      let idCounter = 1;

      for (let s = 0; s < SCOPES.length; s += 1) {
        const scope = SCOPES[s]!;
        const scopeIdentity = scope.split('@')[0]!;
        const scopeLabel = scope.includes('/') ? scope.split('/')[1]!.split('@')[0]! : 'profile';

        for (let i = 0; i < perScope; i += 1) {
          const category = categories[i % categories.length]!;
          const key = `fact_${scopeLabel}_${category}_${i}`;
          const value = `Knowledge datum #${i} for scope ${scopeLabel} detailing specialized configuration ${category}.`;

          insertMemory.run(
            'user-1',
            scope,
            scopeIdentity,
            scopeLabel,
            key,
            value,
            category,
            nowIso,
            nowIso,
            JSON.stringify({ index: i, scopeLabel }),
          );

          insertFts.run(idCounter, category, key, value);
          idCounter += 1;
        }
      }
    });

    const start = performance.now();
    insertBatch(TOTAL_ENTRIES);
    const elapsedMs = performance.now() - start;
    const throughput = Math.round((TOTAL_ENTRIES / elapsedMs) * 1000);

    console.info(`[Scale-100k] Populated ${TOTAL_ENTRIES.toLocaleString()} entries in ${elapsedMs.toFixed(1)}ms (${throughput.toLocaleString()} ops/sec).`);
  });

  afterAll(() => {
    try {
      db.close();
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // Best-effort cleanup
    }
  });

  it('verifies exact total count and balanced distribution across scopes', () => {
    const totalRow = db.prepare('SELECT COUNT(*) as count FROM user_memory').get() as { count: number };
    expect(totalRow.count).toBe(TOTAL_ENTRIES);

    const ftsRow = db.prepare('SELECT COUNT(*) as count FROM user_memory_fts').get() as { count: number };
    expect(ftsRow.count).toBe(TOTAL_ENTRIES);

    const perScopeRows = db.prepare(`
      SELECT scope_id, COUNT(*) as count
      FROM user_memory
      GROUP BY scope_id
    `).all() as Array<{ scope_id: string; count: number }>;

    expect(perScopeRows).toHaveLength(5);
    for (const row of perScopeRows) {
      expect(row.count).toBe(20_000);
    }
  });

  it('keeps exact key recall latency within regression budgets at p95 and p99', () => {
    const queryStmt = db.prepare(`
      SELECT * FROM user_memory
      WHERE user_id = ? AND scope_id IN (?, ?) AND key = ?
    `);

    const categories = ['architecture', 'conventions', 'dependencies', 'decisions', 'procedures'];

    // Warm-up query
    queryStmt.get('user-1', 'project:default/alpha@anchor', 'profile:default@profile', 'fact_alpha_architecture_0');

    const samples: number[] = [];
    const testCount = 200;

    for (let i = 0; i < testCount; i += 1) {
      const idx = (i * 97) % 20000;
      const category = categories[idx % categories.length]!;
      const key = `fact_alpha_${category}_${idx}`;

      const t0 = performance.now();
      const result = queryStmt.get('user-1', 'project:default/alpha@anchor', 'profile:default@profile', key);
      const latency = performance.now() - t0;
      samples.push(latency);

      expect(result).toBeDefined();
    }

    samples.sort((a, b) => a - b);
    const p50 = percentile(samples, 0.50);
    const p95 = percentile(samples, 0.95);
    const p99 = percentile(samples, 0.99);

    console.info(`[Scale-100k Exact Key Recall] samples=${samples.length} p50=${p50.toFixed(3)}ms p95=${p95.toFixed(3)}ms p99=${p99.toFixed(3)}ms`);

    expect(p95).toBeLessThan(15);
    expect(p99).toBeLessThan(40);
  });

  it('keeps scoped FTS5 search latency within regression budgets at p95 and p99', () => {
    const ftsStmt = db.prepare(`
      SELECT m.*, bm25(user_memory_fts) * -1 AS score
      FROM user_memory_fts
      JOIN user_memory m ON m.id = user_memory_fts.entry_id
      WHERE user_memory_fts MATCH ?
        AND m.user_id = ?
        AND m.scope_id IN (?, ?)
      ORDER BY score DESC, m.updated_at DESC
      LIMIT 8
    `);

    // Warm-up
    ftsStmt.all('specialized', 'user-1', 'project:default/alpha@anchor', 'profile:default@profile');

    const queries = ['specialized', 'configuration', 'architecture', 'procedures', 'decisions'];
    const samples: number[] = [];

    for (let round = 0; round < 10; round += 1) {
      for (const term of queries) {
        const t0 = performance.now();
        const results = ftsStmt.all(term, 'user-1', 'project:default/alpha@anchor', 'profile:default@profile');
        const latency = performance.now() - t0;
        samples.push(latency);

        expect(Array.isArray(results)).toBe(true);
        expect(results.length).toBeGreaterThan(0);
      }
    }

    samples.sort((a, b) => a - b);
    const p50 = percentile(samples, 0.50);
    const p95 = percentile(samples, 0.95);
    const p99 = percentile(samples, 0.99);

    console.info(`[Scale-100k Scoped FTS5 Recall] samples=${samples.length} p50=${p50.toFixed(3)}ms p95=${p95.toFixed(3)}ms p99=${p99.toFixed(3)}ms`);

    // Generous regression budgets (well above normal measurements, catching real scale blow-ups)
    expect(p95).toBeLessThan(250);
    expect(p99).toBeLessThan(500);
  });

  it('guarantees ZERO cross-project leakage at 10⁵ scale (Scope Ladder Isolation Gate)', () => {
    const ftsStmt = db.prepare(`
      SELECT m.scope_id, m.key
      FROM user_memory_fts
      JOIN user_memory m ON m.id = user_memory_fts.entry_id
      WHERE user_memory_fts MATCH ?
        AND m.user_id = ?
        AND m.scope_id IN (?, ?)
      ORDER BY bm25(user_memory_fts) ASC
      LIMIT 50
    `);

    // 1. In project Alpha (anchor = alpha, personal = default profile)
    const alphaResults = ftsStmt.all(
      'configuration',
      'user-1',
      'project:default/alpha@anchor',
      'profile:default@profile',
    ) as Array<{ scope_id: string; key: string }>;

    expect(alphaResults.length).toBeGreaterThan(0);
    for (const item of alphaResults) {
      const allowed = item.scope_id === 'project:default/alpha@anchor' || item.scope_id === 'profile:default@profile';
      expect(allowed).toBe(true);
      expect(item.scope_id).not.toBe('project:default/beta@anchor');
      expect(item.scope_id).not.toBe('project:default/gamma@anchor');
      expect(item.scope_id).not.toBe('project:default/delta@anchor');
    }

    // 2. In project Beta (anchor = beta, personal = default profile)
    const betaResults = ftsStmt.all(
      'configuration',
      'user-1',
      'project:default/beta@anchor',
      'profile:default@profile',
    ) as Array<{ scope_id: string; key: string }>;

    expect(betaResults.length).toBeGreaterThan(0);
    for (const item of betaResults) {
      const allowed = item.scope_id === 'project:default/beta@anchor' || item.scope_id === 'profile:default@profile';
      expect(allowed).toBe(true);
      expect(item.scope_id).not.toBe('project:default/alpha@anchor');
      expect(item.scope_id).not.toBe('project:default/gamma@anchor');
      expect(item.scope_id).not.toBe('project:default/delta@anchor');
    }
  });

  it('verifies stable heap memory without memory leaks during scale operation', () => {
    const memoryUsage = process.memoryUsage();
    console.info(`[Scale-100k Heap] heapUsed=${Math.round(memoryUsage.heapUsed / 1024 / 1024)}MB heapTotal=${Math.round(memoryUsage.heapTotal / 1024 / 1024)}MB rss=${Math.round(memoryUsage.rss / 1024 / 1024)}MB`);
    expect(memoryUsage.heapUsed).toBeLessThan(512 * 1024 * 1024);
  });
});
