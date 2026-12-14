import fs from 'node:fs';
import path from 'node:path';
import {
  openUnifiedSqliteConnection,
  type ISqliteConnection,
} from '../../../../shared/persistence/ISqliteConnection.js';
import {
  runDomainSqliteMigrations,
  type DomainSqliteMigrationStep,
} from '../../../../shared/persistence/DomainSqliteMigrator.js';

const GOVERNANCE_SURFACE_MIGRATIONS: readonly DomainSqliteMigrationStep[] = [
  {
    version: 1,
    name: 'governance_surface_state_v1',
    upSql: `
      CREATE TABLE IF NOT EXISTS governance_surface_kv (
        key TEXT PRIMARY KEY,
        payload_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `,
    downSql: `
      DROP TABLE IF EXISTS governance_surface_kv;
    `,
  },
];

/**
 * ACID SQLite backing store for Desktop standing grants and conversation
 * allowances (`/api/governance/standing-grants`, `/api/governance/allowances`),
 * with idempotent one-time import from legacy flat JSON files.
 */
export class GovernanceSurfaceStateStore {
  private readonly conn: ISqliteConnection;

  public constructor(dbPathOrConn: string | ISqliteConnection) {
    this.conn =
      typeof dbPathOrConn === 'string'
        ? openUnifiedSqliteConnection(dbPathOrConn)
        : dbPathOrConn;
    runDomainSqliteMigrations(this.conn, 'governance_surface_state', GOVERNANCE_SURFACE_MIGRATIONS);
  }

  public getStandingGrants(legacyJsonFile?: string): unknown[] {
    const existing = this.readKey<unknown[]>('standing_grants');
    if (existing !== null) {
      return existing;
    }
    const imported = this.importLegacyJson<unknown[]>(legacyJsonFile, []);
    if (imported.length > 0) {
      this.setStandingGrants(imported);
    }
    return imported;
  }

  public setStandingGrants(grants: readonly unknown[]): void {
    this.writeKey('standing_grants', grants);
  }

  public getAllowances(legacyJsonFile?: string): Record<string, unknown> {
    const existing = this.readKey<Record<string, unknown>>('conversation_allowances');
    if (existing !== null) {
      return existing;
    }
    const imported = this.importLegacyJson<Record<string, unknown>>(legacyJsonFile, {});
    if (Object.keys(imported).length > 0) {
      this.setAllowances(imported);
    }
    return imported;
  }

  public setAllowances(allowances: Record<string, unknown>): void {
    this.writeKey('conversation_allowances', allowances);
  }

  public close(): void {
    this.conn.close();
  }

  private readKey<T>(key: string): T | null {
    const row = this.conn
      .prepare('SELECT payload_json FROM governance_surface_kv WHERE key = ?')
      .get(key) as { payload_json?: string } | undefined;
    if (!row?.payload_json) {
      return null;
    }
    try {
      return JSON.parse(row.payload_json) as T;
    } catch {
      return null;
    }
  }

  private writeKey(key: string, value: unknown): void {
    const now = new Date().toISOString();
    this.conn
      .prepare(
        `INSERT INTO governance_surface_kv (key, payload_json, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET payload_json = excluded.payload_json, updated_at = excluded.updated_at`,
      )
      .run(key, JSON.stringify(value), now);
  }

  private importLegacyJson<T>(legacyJsonFile: string | undefined, fallback: T): T {
    if (!legacyJsonFile || !fs.existsSync(legacyJsonFile)) {
      return fallback;
    }
    try {
      return JSON.parse(fs.readFileSync(legacyJsonFile, 'utf8')) as T;
    } catch {
      return fallback;
    }
  }
}

const storeCache = new Map<string, GovernanceSurfaceStateStore>();

export function getGovernanceSurfaceStateStore(stateDir: string): GovernanceSurfaceStateStore {
  const dbPath = path.join(stateDir, 'governance-surface-state.db');
  const cached = storeCache.get(dbPath);
  if (cached) {
    return cached;
  }
  const created = new GovernanceSurfaceStateStore(dbPath);
  storeCache.set(dbPath, created);
  return created;
}
