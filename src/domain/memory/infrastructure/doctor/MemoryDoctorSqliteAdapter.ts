/**
 * Doctor of the memory plane — the SQLite adapter.
 *
 * It reads the memory table as it is and writes only what the doctor asked
 * for. It never creates the schema: the schema belongs to the memory service,
 * and a doctor that recreated the table would erase the plane it came to
 * audit.
 */

import { Database } from '../../../../shared/infrastructure/storage/Database.js';
import { SecureStorageService } from '../../../../application/services/SecureStorageService.js';
import type {
  MemoryDoctorDataPort,
  MemoryDoctorRow,
  MemoryScopeIndexHealth,
} from '../../application/doctor/MemoryDoctorPorts.js';

type MemoryRow = {
  id: number;
  user_id: string;
  scope_id?: string | null;
  scope_identity?: string | null;
  scope_label?: string | null;
  key: string;
  value: string;
  category: string;
  created_at: string;
  updated_at: string;
  deleted_at?: string | null;
  metadata_json?: string | null;
  recall_count?: number | null;
  last_recalled_at?: string | null;
};

const SCOPE_COLUMNS = ['scope_id', 'scope_identity', 'scope_label'];

export class MemoryDoctorSqliteAdapter implements MemoryDoctorDataPort {
  constructor(
    private readonly database: () => Promise<Database> = () => Database.getInstance(),
    private readonly secureStorage: SecureStorageService = new SecureStorageService(),
  ) {}

  public async listMemories(input: { userId?: string | null }): Promise<MemoryDoctorRow[]> {
    const db = await this.database();
    if (!this.hasScopedSchema(db)) {
      return [];
    }

    const rows = input.userId
      ? db.all<MemoryRow>(
          'SELECT * FROM user_memory WHERE user_id = ? ORDER BY id',
          [input.userId],
        )
      : db.all<MemoryRow>('SELECT * FROM user_memory ORDER BY id');

    return rows.map((row) => this.toRow(row));
  }

  public async shadowMemory(input: { id: number; at: string }): Promise<void> {
    const db = await this.database();
    db.run(
      'UPDATE user_memory SET deleted_at = ?, updated_at = ? WHERE id = ?',
      [input.at, input.at, input.id],
    );
  }

  public async moveMemory(input: {
    id: number;
    toScopeId: string;
    toScopeIdentity: string;
    toScopeLabel: string;
    at: string;
  }): Promise<void> {
    const db = await this.database();
    const row = db.get<MemoryRow>('SELECT * FROM user_memory WHERE id = ?', [input.id]);
    if (!row) {
      return;
    }

    // The key is unique inside a scope: moving a fact onto an occupied key
    // hides the old copy first, exactly like a shadow.
    const occupant = db.get<MemoryRow>(
      'SELECT * FROM user_memory WHERE user_id = ? AND scope_id = ? AND key = ? AND id <> ?',
      [row.user_id, input.toScopeId, row.key, input.id],
    );
    if (occupant) {
      db.run(
        'UPDATE user_memory SET deleted_at = ?, updated_at = ? WHERE id = ?',
        [input.at, input.at, occupant.id],
      );
    }

    db.run(
      'UPDATE user_memory SET scope_id = ?, scope_identity = ?, scope_label = ?, updated_at = ? WHERE id = ?',
      [input.toScopeId, input.toScopeIdentity, input.toScopeLabel, input.at, input.id],
    );
  }

  public async scopeIndexHealth(): Promise<MemoryScopeIndexHealth> {
    const db = await this.database();
    const table = db.get<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'user_memory'",
    );
    if (!table) {
      return {
        tableExists: false,
        scopedColumns: false,
        compositeIndex: false,
        rowsWithoutScope: 0,
        totalRows: 0,
      };
    }

    const scopedColumns = this.hasScopedSchema(db);
    const total = db.get<{ total: number }>('SELECT COUNT(*) AS total FROM user_memory');
    const withoutScope = scopedColumns
      ? db.get<{ total: number }>(
          "SELECT COUNT(*) AS total FROM user_memory WHERE scope_id IS NULL OR TRIM(scope_id) = ''",
        )
      : undefined;

    const indexes = db.all<{ name: string; sql: string | null }>(
      "SELECT name, sql FROM sqlite_master WHERE type = 'index' AND tbl_name = 'user_memory'",
    );
    const compositeIndex = indexes.some(
      (index) => typeof index.sql === 'string' && index.sql.includes('scope_id'),
    );

    return {
      tableExists: true,
      scopedColumns,
      compositeIndex,
      rowsWithoutScope: Number(withoutScope?.total ?? 0),
      totalRows: Number(total?.total ?? 0),
    };
  }

  public async ensureScopeIndex(): Promise<boolean> {
    const db = await this.database();
    if (!this.hasScopedSchema(db)) {
      return false;
    }
    db.run(
      'CREATE INDEX IF NOT EXISTS idx_user_memory_scope ON user_memory(user_id, scope_id, updated_at DESC)',
    );
    const health = await this.scopeIndexHealth();
    return health.compositeIndex;
  }

  private hasScopedSchema(db: Database): boolean {
    const columns = db.all<{ name: string }>('PRAGMA table_info(user_memory)');
    if (columns.length === 0) {
      return false;
    }
    const names = new Set(columns.map((column) => column.name));
    return SCOPE_COLUMNS.every((column) => names.has(column));
  }

  private toRow(row: MemoryRow): MemoryDoctorRow {
    return {
      id: row.id,
      userId: row.user_id,
      scopeId: String(row.scope_id ?? ''),
      scopeIdentity: String(row.scope_identity ?? ''),
      scopeLabel: String(row.scope_label ?? ''),
      key: row.key,
      value: this.secureStorage.decryptString(row.value) || '',
      category: row.category,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      deletedAt: row.deleted_at || null,
      metadata: parseMetadata(row.metadata_json),
      recallCount: Number(row.recall_count || 0),
      lastRecalledAt: row.last_recalled_at || null,
    };
  }
}

function parseMetadata(raw: string | null | undefined): Record<string, unknown> {
  if (!raw) {
    return {};
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}
