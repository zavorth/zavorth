import fs from 'node:fs';
import path from 'node:path';
import DatabaseLib, { type Database as SQLiteDatabase } from 'better-sqlite3';
import type {
  ChannelConnectionInstance,
  ChannelConnectionStoreContract,
} from '../../../../contracts/channel/ChannelConnectionContract.js';

interface ConnectionRow {
  connection_id: string;
  channel_id: string;
  connector_provider: string;
  credential_ref: string | null;
  enabled: number;
  account_label: string | null;
  metadata: string | null;
  updated_at: string;
}

export class SqliteChannelConnectionStore implements ChannelConnectionStoreContract {
  private readonly db: SQLiteDatabase;

  constructor(dbOrPath?: SQLiteDatabase | string) {
    if (dbOrPath && typeof dbOrPath === 'object') {
      this.db = dbOrPath;
    } else {
      const dbPath = typeof dbOrPath === 'string'
        ? dbOrPath
        : path.join(process.cwd(), 'data', 'runtime', 'channel-connections.db');

      if (dbPath !== ':memory:') {
        fs.mkdirSync(path.dirname(dbPath), { recursive: true });
      }

      this.db = new DatabaseLib(dbPath);
    }

    this.initSchema();
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS channel_connections (
        connection_id TEXT PRIMARY KEY,
        channel_id TEXT NOT NULL,
        connector_provider TEXT NOT NULL,
        credential_ref TEXT,
        enabled INTEGER NOT NULL DEFAULT 1,
        account_label TEXT,
        metadata TEXT,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_channel_connections_channel_id
        ON channel_connections (channel_id);
    `);
  }

  public saveConnection(connection: ChannelConnectionInstance): void {
    const statement = this.db.prepare(`
      INSERT INTO channel_connections (
        connection_id,
        channel_id,
        connector_provider,
        credential_ref,
        enabled,
        account_label,
        metadata,
        updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(connection_id) DO UPDATE SET
        channel_id = excluded.channel_id,
        connector_provider = excluded.connector_provider,
        credential_ref = excluded.credential_ref,
        enabled = excluded.enabled,
        account_label = excluded.account_label,
        metadata = excluded.metadata,
        updated_at = excluded.updated_at
    `);

    const metadataJson = connection.metadata ? JSON.stringify(connection.metadata) : null;
    const updatedAt = new Date().toISOString();

    statement.run(
      connection.connectionId,
      connection.channelId,
      connection.connectorProvider,
      connection.credentialRef ?? null,
      connection.enabled ? 1 : 0,
      connection.accountLabel ?? null,
      metadataJson,
      updatedAt,
    );
  }

  public getConnection(connectionId: string): ChannelConnectionInstance | null {
    const statement = this.db.prepare<[string], ConnectionRow>(`
      SELECT connection_id, channel_id, connector_provider, credential_ref, enabled, account_label, metadata, updated_at
      FROM channel_connections
      WHERE connection_id = ?
    `);

    const row = statement.get(connectionId);
    return row ? this.mapRow(row) : null;
  }

  public listConnections(channelId?: string): ChannelConnectionInstance[] {
    if (channelId) {
      const statement = this.db.prepare<[string], ConnectionRow>(`
        SELECT connection_id, channel_id, connector_provider, credential_ref, enabled, account_label, metadata, updated_at
        FROM channel_connections
        WHERE channel_id = ?
        ORDER BY connection_id ASC
      `);

      return statement.all(channelId).map((row) => this.mapRow(row));
    }

    const statement = this.db.prepare<[], ConnectionRow>(`
      SELECT connection_id, channel_id, connector_provider, credential_ref, enabled, account_label, metadata, updated_at
      FROM channel_connections
      ORDER BY channel_id ASC, connection_id ASC
    `);

    return statement.all().map((row) => this.mapRow(row));
  }

  public deleteConnection(connectionId: string): boolean {
    const statement = this.db.prepare('DELETE FROM channel_connections WHERE connection_id = ?');
    const result = statement.run(connectionId);
    return result.changes > 0;
  }

  public close(): void {
    if (this.db.open) {
      this.db.close();
    }
  }

  private mapRow(row: ConnectionRow): ChannelConnectionInstance {
    let parsedMetadata: Record<string, unknown> | undefined;
    if (row.metadata) {
      try {
        parsedMetadata = JSON.parse(row.metadata) as Record<string, unknown>;
      } catch {
        parsedMetadata = undefined;
      }
    }

    return {
      connectionId: row.connection_id,
      channelId: row.channel_id,
      connectorProvider: row.connector_provider,
      credentialRef: row.credential_ref ?? undefined,
      enabled: row.enabled === 1,
      accountLabel: row.account_label ?? undefined,
      metadata: parsedMetadata,
    };
  }
}
