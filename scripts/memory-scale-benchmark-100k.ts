import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { performance } from 'node:perf_hooks';
import DatabaseLib, { Database as SQLiteDatabase } from 'better-sqlite3';

const TOTAL_ENTRIES = 100_000;
const SCOPES = [
  'profile:default@profile',
  'project:default/alpha@anchor',
  'project:default/beta@anchor',
  'project:default/gamma@anchor',
  'project:default/delta@anchor',
] as const;

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const index = Math.min(Math.floor(sorted.length * p), sorted.length - 1);
  return sorted[index] ?? 0;
}

export async function runScaleBenchmark(): Promise<{
  ok: boolean;
  totalEntries: number;
  populateMs: number;
  throughput: number;
  exactP50: number;
  exactP95: number;
  exactP99: number;
  ftsP50: number;
  ftsP95: number;
  ftsP99: number;
  zeroLeak: boolean;
}> {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-scale-cli-'));
  const dbPath = path.join(tempDir, 'scale_bench.db');
  const db = new DatabaseLib(dbPath);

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
  const nowIso = new Date().toISOString();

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

  const tStart = performance.now();
  insertBatch(TOTAL_ENTRIES);
  const populateMs = performance.now() - tStart;
  const throughput = Math.round((TOTAL_ENTRIES / populateMs) * 1000);

  // Exact recall benchmark
  const queryStmt = db.prepare(`
    SELECT * FROM user_memory
    WHERE user_id = ? AND scope_id IN (?, ?) AND key = ?
  `);

  const exactSamples: number[] = [];
  for (let i = 0; i < 200; i += 1) {
    const idx = (i * 97) % 20000;
    const category = categories[idx % categories.length]!;
    const key = `fact_alpha_${category}_${idx}`;

    const t0 = performance.now();
    queryStmt.get('user-1', 'project:default/alpha@anchor', 'profile:default@profile', key);
    exactSamples.push(performance.now() - t0);
  }

  exactSamples.sort((a, b) => a - b);
  const exactP50 = percentile(exactSamples, 0.50);
  const exactP95 = percentile(exactSamples, 0.95);
  const exactP99 = percentile(exactSamples, 0.99);

  // FTS5 benchmark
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

  const queries = ['specialized', 'configuration', 'architecture', 'procedures', 'decisions'];
  const ftsSamples: number[] = [];

  for (let round = 0; round < 10; round += 1) {
    for (const term of queries) {
      const t0 = performance.now();
      ftsStmt.all(term, 'user-1', 'project:default/alpha@anchor', 'profile:default@profile');
      ftsSamples.push(performance.now() - t0);
    }
  }

  ftsSamples.sort((a, b) => a - b);
  const ftsP50 = percentile(ftsSamples, 0.50);
  const ftsP95 = percentile(ftsSamples, 0.95);
  const ftsP99 = percentile(ftsSamples, 0.99);

  // Scope isolation validation
  const leakStmt = db.prepare(`
    SELECT m.scope_id
    FROM user_memory_fts
    JOIN user_memory m ON m.id = user_memory_fts.entry_id
    WHERE user_memory_fts MATCH ?
      AND m.user_id = ?
      AND m.scope_id IN (?, ?)
    ORDER BY bm25(user_memory_fts) ASC
    LIMIT 100
  `);

  const alphaResults = leakStmt.all(
    'configuration',
    'user-1',
    'project:default/alpha@anchor',
    'profile:default@profile',
  ) as Array<{ scope_id: string }>;

  const leaked = alphaResults.some(
    (item) => item.scope_id !== 'project:default/alpha@anchor' && item.scope_id !== 'profile:default@profile',
  );

  db.close();
  try {
    fs.rmSync(tempDir, { recursive: true, force: true });
  } catch {
    // Best-effort cleanup
  }

  return {
    ok: !leaked && exactP95 < 15 && ftsP95 < 250,
    totalEntries: TOTAL_ENTRIES,
    populateMs,
    throughput,
    exactP50,
    exactP95,
    exactP99,
    ftsP50,
    ftsP95,
    ftsP99,
    zeroLeak: !leaked,
  };
}

// Executed directly
if (process.argv[1]?.endsWith('memory-scale-benchmark-100k.ts') || process.argv[1]?.endsWith('memory-scale-benchmark-100k.js')) {
  runScaleBenchmark().then((res) => {
    console.log(JSON.stringify(res, null, 2));
    process.exit(res.ok ? 0 : 1);
  }).catch((err) => {
    console.error('Scale benchmark failed:', err);
    process.exit(1);
  });
}
