import type { Database as SQLiteDatabase } from 'better-sqlite3';

export type VaultAgentPolicy = 'ask' | 'allow' | 'deny';

export interface VaultAccessEvaluation {
  readonly agentId: string;
  readonly policy: VaultAgentPolicy;
  readonly allowed: boolean;
  readonly requiresApproval: boolean;
}

export interface RoomSharedTableColumnDTO {
  readonly id: string;
  readonly label: string;
}

export interface RoomSharedTableRowDTO {
  readonly id: string;
  readonly cells: Readonly<Record<string, string>>;
}

export interface RoomSharedTableDTO {
  readonly id: string;
  readonly name: string;
  readonly columns: readonly RoomSharedTableColumnDTO[];
  readonly rows: readonly RoomSharedTableRowDTO[];
  readonly updatedAt: number;
}

export interface RoomPinnedFileDTO {
  readonly id: string;
  readonly name: string;
  readonly mimeType: string;
  readonly sizeBytes?: number;
  readonly url?: string;
  readonly source: 'message' | 'upload';
  readonly createdAt: number;
}

function isValidPolicy(value: unknown): value is VaultAgentPolicy {
  return value === 'ask' || value === 'allow' || value === 'deny';
}

/**
 * SQLite-backed Host bridge for Wave F collaborative room data and per-agent vault policies.
 * Enforces agent vault access policies centrally on the Zavorth Host.
 */
export class DesktopRoomCollaborationBridgeService {
  private readonly db: SQLiteDatabase;

  constructor(db?: SQLiteDatabase) {
    if (db) {
      this.db = db;
    } else {
      // Lazy require avoids pulling full storage graph in isolated unit tests
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { Database } = require('../../../../../shared/infrastructure/storage/Database.js') as {
        readonly Database: { getInstanceSync(): { getRawDb(): SQLiteDatabase } };
      };
      this.db = Database.getInstanceSync().getRawDb();
    }
    this.ensureSchema();
  }

  private ensureSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS room_shared_tables (
        channel_id TEXT PRIMARY KEY,
        payload_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS room_pinned_files (
        channel_id TEXT PRIMARY KEY,
        payload_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS vault_agent_policies (
        agent_id TEXT PRIMARY KEY,
        policy TEXT NOT NULL CHECK(policy IN ('ask', 'allow', 'deny')),
        updated_at INTEGER NOT NULL
      );
    `);
  }

  public getRoomTables(channelId: string): readonly RoomSharedTableDTO[] {
    const cleanId = channelId.trim();
    if (!cleanId) return [];
    const row = this.db
      .prepare('SELECT payload_json FROM room_shared_tables WHERE channel_id = ?')
      .get(cleanId) as { readonly payload_json?: string } | undefined;
    if (!row?.payload_json) return [];
    try {
      const parsed: unknown = JSON.parse(row.payload_json);
      return Array.isArray(parsed) ? (parsed as RoomSharedTableDTO[]) : [];
    } catch {
      return [];
    }
  }

  public saveRoomTables(
    channelId: string,
    tables: readonly RoomSharedTableDTO[],
  ): readonly RoomSharedTableDTO[] {
    const cleanId = channelId.trim();
    if (!cleanId) return [];
    const sanitized = Array.isArray(tables) ? tables : [];
    const now = Date.now();
    this.db
      .prepare(
        `INSERT INTO room_shared_tables (channel_id, payload_json, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(channel_id) DO UPDATE SET payload_json = excluded.payload_json, updated_at = excluded.updated_at`,
      )
      .run(cleanId, JSON.stringify(sanitized), now);
    return sanitized;
  }

  public getRoomFiles(channelId: string): readonly RoomPinnedFileDTO[] {
    const cleanId = channelId.trim();
    if (!cleanId) return [];
    const row = this.db
      .prepare('SELECT payload_json FROM room_pinned_files WHERE channel_id = ?')
      .get(cleanId) as { readonly payload_json?: string } | undefined;
    if (!row?.payload_json) return [];
    try {
      const parsed: unknown = JSON.parse(row.payload_json);
      return Array.isArray(parsed) ? (parsed as RoomPinnedFileDTO[]) : [];
    } catch {
      return [];
    }
  }

  public saveRoomFiles(
    channelId: string,
    files: readonly RoomPinnedFileDTO[],
  ): readonly RoomPinnedFileDTO[] {
    const cleanId = channelId.trim();
    if (!cleanId) return [];
    const sanitized = Array.isArray(files) ? files : [];
    const now = Date.now();
    this.db
      .prepare(
        `INSERT INTO room_pinned_files (channel_id, payload_json, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(channel_id) DO UPDATE SET payload_json = excluded.payload_json, updated_at = excluded.updated_at`,
      )
      .run(cleanId, JSON.stringify(sanitized), now);
    return sanitized;
  }

  public listVaultAgentPolicies(): Readonly<Record<string, VaultAgentPolicy>> {
    const rows = this.db
      .prepare('SELECT agent_id, policy FROM vault_agent_policies')
      .all() as ReadonlyArray<{ readonly agent_id: string; readonly policy: string }>;
    const result: Record<string, VaultAgentPolicy> = {};
    for (const row of rows) {
      if (isValidPolicy(row.policy)) {
        result[row.agent_id] = row.policy;
      }
    }
    return result;
  }

  public setVaultAgentPolicy(agentId: string, policy: VaultAgentPolicy): Readonly<Record<string, VaultAgentPolicy>> {
    const cleanId = agentId.trim();
    if (!cleanId || !isValidPolicy(policy)) {
      return this.listVaultAgentPolicies();
    }
    const now = Date.now();
    this.db
      .prepare(
        `INSERT INTO vault_agent_policies (agent_id, policy, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(agent_id) DO UPDATE SET policy = excluded.policy, updated_at = excluded.updated_at`,
      )
      .run(cleanId, policy, now);
    return this.listVaultAgentPolicies();
  }

  public evaluateAgentVaultAccess(agentId: string): VaultAccessEvaluation {
    const cleanId = agentId.trim();
    const row = cleanId
      ? (this.db
          .prepare('SELECT policy FROM vault_agent_policies WHERE agent_id = ?')
          .get(cleanId) as { readonly policy?: string } | undefined)
      : undefined;
    const policy: VaultAgentPolicy = isValidPolicy(row?.policy) ? row.policy : 'ask';
    return {
      agentId: cleanId,
      policy,
      allowed: policy === 'allow',
      requiresApproval: policy === 'ask',
    };
  }
}
