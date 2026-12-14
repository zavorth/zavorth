import fs from 'node:fs';
import type { ISqliteConnection } from './ISqliteConnection.js';

export interface DomainSqliteMigrationStep {
  readonly version: number;
  readonly name: string;
  readonly upSql: string;
  readonly downSql: string;
}

export interface DomainMigrationResult {
  readonly domain: string;
  readonly appliedVersions: readonly number[];
  readonly currentVersion: number;
}

/**
 * Creates a timestamped backup of an existing on-disk SQLite database before
 * running schema migrations. Returns the backup path or null for `:memory:`.
 */
export function backupSqliteFileIfExists(dbPath: string): string | null {
  if (!dbPath || dbPath === ':memory:' || !fs.existsSync(dbPath)) {
    return null;
  }
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = `${dbPath}.bak-${stamp}`;
  fs.copyFileSync(dbPath, backupPath);
  return backupPath;
}

function ensureMigrationsTable(conn: ISqliteConnection): void {
  conn.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      domain TEXT NOT NULL,
      version INTEGER NOT NULL,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL,
      PRIMARY KEY (domain, version)
    );
  `);
}

function verifyQuickCheck(conn: ISqliteConnection): void {
  const row = conn.prepare('PRAGMA quick_check').get() as Record<string, unknown> | undefined;
  const result = typeof row?.quick_check === 'string' ? row.quick_check : 'unknown';
  if (result.toLowerCase() !== 'ok') {
    throw new Error(`SQLite integrity check failed before migration: ${result}`);
  }
}

/**
 * Applies ordered domain-namespaced schema migrations atomically without
 * colliding on global `PRAGMA user_version`.
 */
export function runDomainSqliteMigrations(
  conn: ISqliteConnection,
  domain: string,
  migrations: readonly DomainSqliteMigrationStep[],
): DomainMigrationResult {
  verifyQuickCheck(conn);
  ensureMigrationsTable(conn);

  const existingRows = conn
    .prepare('SELECT version FROM schema_migrations WHERE domain = ? ORDER BY version ASC')
    .all(domain) as Array<{ version: number }>;
  const appliedSet = new Set(existingRows.map((row) => Number(row.version)));
  let currentVersion = existingRows.length > 0 ? Math.max(...existingRows.map((r) => Number(r.version))) : 0;

  const sorted = [...migrations].sort((a, b) => a.version - b.version);
  const appliedVersions: number[] = [];

  for (const step of sorted) {
    if (appliedSet.has(step.version)) {
      continue;
    }
    conn.transaction(() => {
      conn.exec(step.upSql);
      conn
        .prepare('INSERT INTO schema_migrations (domain, version, name, applied_at) VALUES (?, ?, ?, ?)')
        .run(domain, step.version, step.name, new Date().toISOString());
    });
    appliedVersions.push(step.version);
    currentVersion = Math.max(currentVersion, step.version);
  }

  return { domain, appliedVersions, currentVersion };
}

/**
 * Rolls back applied migrations for `domain` down to `targetVersion` using
 * each step's mandatory `downSql` inside atomic transactions.
 */
export function rollbackDomainSqliteMigration(
  conn: ISqliteConnection,
  domain: string,
  migrations: readonly DomainSqliteMigrationStep[],
  targetVersion: number,
): readonly number[] {
  ensureMigrationsTable(conn);
  const existingRows = conn
    .prepare('SELECT version FROM schema_migrations WHERE domain = ? AND version > ? ORDER BY version DESC')
    .all(domain, targetVersion) as Array<{ version: number }>;
  const byVersion = new Map(migrations.map((m) => [m.version, m]));
  const rolledBack: number[] = [];

  for (const row of existingRows) {
    const version = Number(row.version);
    const step = byVersion.get(version);
    if (!step) {
      throw new Error(`Missing downSql migration definition for domain "${domain}" v${version}.`);
    }
    conn.transaction(() => {
      conn.exec(step.downSql);
      conn.prepare('DELETE FROM schema_migrations WHERE domain = ? AND version = ?').run(domain, version);
    });
    rolledBack.push(version);
  }

  return rolledBack;
}
