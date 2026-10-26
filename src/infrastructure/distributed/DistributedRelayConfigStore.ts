import fs from 'node:fs';
import path from 'node:path';
import DatabaseLib, { type Database as SQLiteDatabase } from 'better-sqlite3';

import { config } from '../../shared/config/index.js';

export type DistributedRelayConnectionConfig = {
  readonly endpointUrl: string;
  /** Stored locally only; never logged nor emitted to any telemetry. */
  readonly bearerToken: string | null;
  readonly enabled: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
};

export type DistributedRelayConfigStoreOptions = {
  readonly dbPath?: string;
  readonly db?: SQLiteDatabase;
};

/**
 * Single-row persistent store for the distributed interceptor relay
 * connection. Owns its SQLite file so the fleet endpoint survives process
 * restarts (plug-and-play provisioning): set once, attached at every boot.
 */
export class DistributedRelayConfigStore {
  private static defaultStore: DistributedRelayConfigStore | null = null;

  private readonly db: SQLiteDatabase;
  private readonly ownsDb: boolean;

  public constructor(options: DistributedRelayConfigStoreOptions = {}) {
    if (options.db) {
      this.db = options.db;
      this.ownsDb = false;
    } else {
      const dbPath =
        options.dbPath ??
        path.join(config.projectRoot, 'data', 'runtime', 'distributed-relay.sqlite');
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
      this.db = new DatabaseLib(dbPath);
      this.ownsDb = true;
    }
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS distributed_relay_config (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        endpoint_url TEXT NOT NULL,
        bearer_token TEXT,
        enabled INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);
  }

  public get(): DistributedRelayConnectionConfig | null {
    const row = this.db.prepare('SELECT * FROM distributed_relay_config WHERE id = 1').get() as
      | Record<string, unknown>
      | undefined;
    if (!row) {
      return null;
    }
    return {
      endpointUrl: String(row.endpoint_url),
      bearerToken: row.bearer_token == null ? null : String(row.bearer_token),
      enabled: Number(row.enabled) === 1,
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  public saveConfig(input: { endpointUrl: string; bearerToken?: string | null }): DistributedRelayConnectionConfig {
    const existing = this.get();
    const now = new Date().toISOString();
    const createdAt = existing?.createdAt ?? now;
    this.db
      .prepare(
        `INSERT OR REPLACE INTO distributed_relay_config
         (id, endpoint_url, bearer_token, enabled, created_at, updated_at)
         VALUES (1, ?, ?, ?, ?, ?)`,
      )
      .run(input.endpointUrl, input.bearerToken ?? null, existing?.enabled ? 1 : 0, createdAt, now);
    const saved = this.get();
    if (!saved) {
      throw new Error('[DistributedRelayConfigStore] save produced no row.');
    }
    return saved;
  }

  public setEnabled(enabled: boolean): void {
    this.db
      .prepare('UPDATE distributed_relay_config SET enabled = ?, updated_at = ? WHERE id = 1')
      .run(enabled ? 1 : 0, new Date().toISOString());
  }

  public clear(): void {
    this.db.exec('DELETE FROM distributed_relay_config WHERE id = 1');
  }

  public close(): void {
    if (this.ownsDb) {
      this.db.close();
    }
  }

  public static getDefaultStore(): DistributedRelayConfigStore {
    if (!this.defaultStore) {
      this.defaultStore = new DistributedRelayConfigStore();
    }
    return this.defaultStore;
  }

  public static setDefaultStore(store: DistributedRelayConfigStore | null): void {
    this.defaultStore = store;
  }

  public static clearForTests(): void {
    if (this.defaultStore) {
      this.defaultStore.clear();
      this.defaultStore.close();
    }
    this.defaultStore = null;
  }
}
