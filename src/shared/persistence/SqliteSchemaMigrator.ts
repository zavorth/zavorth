import type { DatabaseSync } from 'node:sqlite';

export interface SqliteMigrationStep {
  readonly version: number;
  readonly name: string;
  readonly upSql: string;
}

export interface SqliteIntegrityReport {
  readonly ok: boolean;
  readonly detail: string;
}

/**
 * Verifies SQLite page/index integrity using `PRAGMA quick_check`.
 */
export function verifySqliteIntegrity(db: DatabaseSync): SqliteIntegrityReport {
  const row = db.prepare('PRAGMA quick_check').get() as Record<string, unknown> | undefined;
  const result = typeof row?.quick_check === 'string' ? row.quick_check : 'unknown';
  return {
    ok: result.toLowerCase() === 'ok',
    detail: result,
  };
}

/**
 * Applies ordered schema migrations using `PRAGMA user_version` inside
 * atomic transactions, verifying database integrity beforehand.
 */
export function runSqliteMigrations(
  db: DatabaseSync,
  migrations: readonly SqliteMigrationStep[],
): { readonly appliedVersions: readonly number[]; readonly currentVersion: number } {
  const integrity = verifySqliteIntegrity(db);
  if (!integrity.ok) {
    throw new Error(`SQLite integrity check failed before migration: ${integrity.detail}`);
  }

  const versionRow = db.prepare('PRAGMA user_version').get() as Record<string, unknown> | undefined;
  let currentVersion = Number(versionRow?.user_version ?? 0) || 0;
  const sorted = [...migrations].sort((a, b) => a.version - b.version);
  const appliedVersions: number[] = [];

  for (const step of sorted) {
    if (step.version <= currentVersion) {
      continue;
    }
    db.exec('BEGIN IMMEDIATE');
    try {
      db.exec(step.upSql);
      db.exec(`PRAGMA user_version = ${Math.floor(step.version)}`);
      db.exec('COMMIT');
      currentVersion = step.version;
      appliedVersions.push(step.version);
    } catch (error: unknown) {
      db.exec('ROLLBACK');
      const msg = error instanceof Error ? error.message : String(error);
      throw new Error(`SQLite migration v${step.version} (${step.name}) failed: ${msg}`);
    }
  }

  return { appliedVersions, currentVersion };
}
