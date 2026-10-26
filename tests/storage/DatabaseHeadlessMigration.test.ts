import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Database } from '../../src/shared/infrastructure/storage/Database.js';
import { config } from '../../src/shared/config/index.js';

type AnyAsPartial = {
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

describe('DatabaseHeadlessMigration', () => {
  let tmpDirs: string[] = [];
  const originalDbPath = config.dbPath;

  beforeEach(() => {
    Database.instance = null;
    (asPartial(Database)).initPromise = null;
  });

  afterEach(() => {
    try {
      Database.instance?.close();
    } catch {
      // Ignore
    }
    Database.instance = null;
    (asPartial(Database)).initPromise = null;

    config.dbPath = originalDbPath;

    for (const dir of tmpDirs) {
      try {
        fs.rmSync(dir, { recursive: true, force: true });
      } catch {
        // Ignore
      }
    }
    tmpDirs = [];
  });

  const getTempDbPath = (): string => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-migration-test-'));
    tmpDirs.push(root);
    return path.join(root, 'zavorth-migration.db');
  };

  it('executes a headless migration atomically and persists changes on commit', async () => {
    const testDbPath = getTempDbPath();
    config.dbPath = testDbPath;

    const db = await Database.getInstance();

    db.executeHeadlessMigration('add_test_column', (sqliteDb) => {
      sqliteDb.exec('CREATE TABLE IF NOT EXISTS test_migration_table (id TEXT PRIMARY KEY, value TEXT);');
      sqliteDb.prepare('INSERT INTO test_migration_table (id, value) VALUES (?, ?)').run('row_1', 'alpha');
    });

    const result = db.get<{ id: string; value: string }>(
      'SELECT id, value FROM test_migration_table WHERE id = ?',
      ['row_1']
    );
    expect(result).toBeDefined();
    expect(result?.value).toBe('alpha');
  });

  it('rolls back atomic headless migration on unhandled error and preserves consistency', async () => {
    const testDbPath = getTempDbPath();
    config.dbPath = testDbPath;

    const db = await Database.getInstance();

    // First ensure baseline table exists
    db.run('CREATE TABLE IF NOT EXISTS rollback_probe_table (id TEXT PRIMARY KEY, status TEXT);');
    db.run('INSERT INTO rollback_probe_table (id, status) VALUES (?, ?)', ['stable_1', 'initial']);

    expect(() => {
      db.executeHeadlessMigration('failing_migration', (sqliteDb) => {
        sqliteDb.prepare('UPDATE rollback_probe_table SET status = ? WHERE id = ?').run('mutated', 'stable_1');
        throw new Error('Simulated headless migration failure');
      });
    }).toThrow('Simulated headless migration failure');

    // Confirm rollback restored the original state
    const record = db.get<{ id: string; status: string }>(
      'SELECT id, status FROM rollback_probe_table WHERE id = ?',
      ['stable_1']
    );
    expect(record?.status).toBe('initial');
  });
});
