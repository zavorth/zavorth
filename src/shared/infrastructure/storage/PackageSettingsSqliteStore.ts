import fs from 'fs';
import path from 'path';
import DatabaseLib, { type Database as SQLiteDatabase } from 'better-sqlite3';

export interface PackageSettingsSqliteStoreOptions {
  readonly db?: SQLiteDatabase;
  readonly dbPath?: string;
}

export type PackageSettingsValues = Record<string, string | number | boolean>;

interface PackageSettingsRow {
  package_id: string;
  settings_json: string;
  updated_at: string;
}

const TABLE_DDL = `
CREATE TABLE IF NOT EXISTS package_settings (
  package_id TEXT PRIMARY KEY,
  settings_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
)`;

/**
 * Package settings store.
 *
 * Values are persisted as one JSON document per package. Secret-typed
 * values arrive here only as vault references — the store never sees the
 * plaintext secret.
 */
export class PackageSettingsSqliteStore {
  private static defaultStore: PackageSettingsSqliteStore | null = null;
  private readonly db: SQLiteDatabase;
  private readonly ownsDb: boolean;

  constructor(options: PackageSettingsSqliteStoreOptions = {}) {
    if (options.db) {
      this.db = options.db;
      this.ownsDb = false;
    } else {
      const dir = options.dbPath ? path.dirname(options.dbPath) : getDefaultDataDir();
      fs.mkdirSync(dir, { recursive: true });
      const file = options.dbPath ?? path.join(dir, 'package-settings.db');
      this.db = new DatabaseLib(file);
      this.ownsDb = true;
    }
    this.db.exec(TABLE_DDL);
  }

  public static getDefault(): PackageSettingsSqliteStore {
    if (!this.defaultStore) {
      this.defaultStore = new PackageSettingsSqliteStore();
    }
    return this.defaultStore;
  }

  public upsert(packageId: string, values: PackageSettingsValues, updatedAt: string): void {
    this.db
      .prepare(
        `INSERT INTO package_settings (package_id, settings_json, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(package_id) DO UPDATE SET
           settings_json = excluded.settings_json,
           updated_at = excluded.updated_at`,
      )
      .run(packageId, JSON.stringify(values), updatedAt);
  }

  public get(packageId: string): PackageSettingsValues | null {
    const row = this.db
      .prepare('SELECT * FROM package_settings WHERE package_id = ?')
      .get(packageId) as PackageSettingsRow | undefined;
    if (!row) {
      return null;
    }
    try {
      const parsed = JSON.parse(row.settings_json) as unknown;
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        return null;
      }
      return parsed as PackageSettingsValues;
    } catch {
      return null;
    }
  }

  public delete(packageId: string): boolean {
    const result = this.db.prepare('DELETE FROM package_settings WHERE package_id = ?').run(packageId);
    return result.changes > 0;
  }

  public close(): void {
    if (this.ownsDb) {
      this.db.close();
    }
  }
}

function getDefaultDataDir(): string {
  const base = process.env.ZAVORTH_HOME ?? '';
  const root = base ? path.join(base, '.zavorth') : path.join(process.cwd(), '.zavorth');
  return path.join(root, 'data');
}
