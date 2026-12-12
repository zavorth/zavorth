import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from '@jest/globals';
import {
  runSqliteMigrations,
  verifySqliteIntegrity,
} from '../../../src/shared/persistence/SqliteSchemaMigrator.js';
import { formatBoundedToolError } from '../../../src/domain/execution/application/services/ToolErrorRedactionService.js';

describe('SqliteSchemaMigrator & ToolErrorRedactionService', () => {
  it('applies versioned migrations idempotently and verifies quick_check integrity', () => {
    const db = new DatabaseSync(':memory:');
    const first = runSqliteMigrations(db, [
      { version: 1, name: 'init_items', upSql: 'CREATE TABLE items (id TEXT PRIMARY KEY);' },
      { version: 2, name: 'add_label', upSql: 'ALTER TABLE items ADD COLUMN label TEXT;' },
    ]);
    expect(first.appliedVersions).toEqual([1, 2]);
    expect(first.currentVersion).toBe(2);

    const second = runSqliteMigrations(db, [
      { version: 1, name: 'init_items', upSql: 'CREATE TABLE items (id TEXT PRIMARY KEY);' },
      { version: 2, name: 'add_label', upSql: 'ALTER TABLE items ADD COLUMN label TEXT;' },
    ]);
    expect(second.appliedVersions).toEqual([]);
    expect(second.currentVersion).toBe(2);
    expect(verifySqliteIntegrity(db).ok).toBe(true);
    db.close();
  });

  it('redacts embedded secrets and caps tool errors at 2048 chars', () => {
    const raw = `Auth failed with token sk-ant-api03-abcdefghijklmnopqrstuvwxyz1234567890 ${'detail '.repeat(400)}`;
    const safe = formatBoundedToolError(new Error(raw));
    expect(safe.length).toBeLessThanOrEqual(2048);
    expect(safe).not.toContain('sk-ant-api03-abcdefghijklmnopqrstuvwxyz1234567890');
    expect(safe).toContain('[redacted-secret]');
    expect(safe.endsWith('...[truncated]')).toBe(true);
  });
});
