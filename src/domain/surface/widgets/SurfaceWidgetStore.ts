import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import BetterSqlite3 from 'better-sqlite3';
import type { SurfaceBlock } from '../../../contracts/surface/SurfaceResponseContract.js';
import { logger } from '../../../logger.js';

export interface PinnedWidget {
  readonly widgetId: string;
  readonly sessionId: string;
  readonly surfaceTarget: string;
  readonly block: SurfaceBlock;
  readonly position: number;
  readonly pinnedByActorId: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface PinWidgetInput {
  readonly widgetId?: string;
  readonly sessionId: string;
  readonly surfaceTarget?: string;
  readonly block: SurfaceBlock;
  readonly position?: number;
  readonly pinnedByActorId?: string;
}

export interface PinnedWidgetReceipt {
  readonly receiptId: string;
  readonly action: 'pin' | 'update' | 'unpin';
  readonly widgetId: string;
  readonly sessionId: string;
  readonly timestamp: string;
  readonly signature: string;
}

export interface WidgetStateRecord {
  readonly widgetId: string;
  readonly sessionId: string;
  readonly tenantId: string;
  readonly state: Record<string, unknown>;
  readonly version: number;
  readonly updatedAt: string;
  readonly expiresAt?: string | null;
}

export interface SetWidgetStateInput {
  readonly widgetId: string;
  readonly sessionId: string;
  readonly tenantId?: string;
  readonly state: Record<string, unknown>;
  readonly expectedVersion?: number;
  readonly ttlMs?: number;
}

export interface PatchWidgetStateInput {
  readonly widgetId: string;
  readonly sessionId: string;
  readonly tenantId?: string;
  readonly patch: Record<string, unknown>;
  readonly expectedVersion?: number;
  readonly ttlMs?: number;
}

export class WidgetStateVersionConflictError extends Error {
  public readonly code = 'VERSION_CONFLICT';
  public constructor(
    public readonly widgetId: string,
    public readonly currentVersion: number,
    public readonly expectedVersion: number,
  ) {
    super(`Version conflict for widget '${widgetId}': current version is ${currentVersion}, expected ${expectedVersion}`);
    this.name = 'WidgetStateVersionConflictError';
  }
}

export class WidgetStatePayloadTooLargeError extends Error {
  public readonly code = 'PAYLOAD_TOO_LARGE';
  public constructor(public readonly widgetId: string, public readonly byteSize: number, public readonly maxBytes: number) {
    super(`State payload for widget '${widgetId}' exceeds limit: ${byteSize} bytes (max ${maxBytes})`);
    this.name = 'WidgetStatePayloadTooLargeError';
  }
}

export const MAX_WIDGET_STATE_BYTES = 64 * 1024; // 64 KB

export interface SurfaceWidgetStoreOptions {
  readonly dbPath?: string;
  readonly clock?: () => Date;
}

interface SqliteWidgetRow {
  widget_id: string;
  session_id: string;
  surface_target: string;
  block_json: string;
  position: number;
  pinned_by_actor_id: string;
  created_at: string;
  updated_at: string;
}

interface SqliteWidgetStateRow {
  widget_id: string;
  session_id: string;
  tenant_id: string;
  state_json: string;
  version: number;
  updated_at: string;
  expires_at?: string | null;
}

export class SurfaceWidgetStore {
  private readonly db: BetterSqlite3.Database;
  private readonly clock: () => Date;
  private readonly inMemoryStateFallback = new Map<string, WidgetStateRecord>();
  private spilloverActive = false;

  constructor(options: SurfaceWidgetStoreOptions = {}) {
    this.clock = options.clock ?? (() => new Date());
    const dbPath = options.dbPath ?? ':memory:';

    if (dbPath !== ':memory:') {
      const dir = path.dirname(dbPath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
    }

    this.db = new BetterSqlite3(dbPath);
    this.configurePragmas();
    this.ensureSchema();
  }

  private configurePragmas(): void {
    try {
      this.db.pragma('journal_mode = WAL');
      this.db.pragma('synchronous = NORMAL');
      this.db.pragma('busy_timeout = 5000');
    } catch (error: unknown) {
      logger.warn('[SurfaceWidgetStore] Failed applying SQLite pragmas:', error);
    }
  }

  private ensureSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS zavorth_pinned_widgets (
        widget_id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        surface_target TEXT NOT NULL,
        block_json TEXT NOT NULL,
        position INTEGER NOT NULL DEFAULT 0,
        pinned_by_actor_id TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_pinned_widgets_session ON zavorth_pinned_widgets(session_id);

      CREATE TABLE IF NOT EXISTS zavorth_widget_state (
        widget_id TEXT NOT NULL,
        session_id TEXT NOT NULL,
        tenant_id TEXT NOT NULL DEFAULT 'default',
        state_json TEXT NOT NULL,
        version INTEGER NOT NULL DEFAULT 1,
        updated_at TEXT NOT NULL,
        expires_at TEXT,
        PRIMARY KEY (widget_id, session_id, tenant_id)
      );
      CREATE INDEX IF NOT EXISTS idx_widget_state_session_tenant ON zavorth_widget_state(session_id, tenant_id);
    `);

    try {
      this.db.exec('ALTER TABLE zavorth_widget_state ADD COLUMN expires_at TEXT;');
    } catch (error) { logger.debug('Column already present in existing database', error); }
  }

  private mapRowToWidget(row: SqliteWidgetRow): PinnedWidget {
    let block: SurfaceBlock;
    try {
      block = JSON.parse(row.block_json) as SurfaceBlock;
    } catch {
      block = { kind: 'text', text: '[Corrupted widget block]' };
    }

    return {
      widgetId: row.widget_id,
      sessionId: row.session_id,
      surfaceTarget: row.surface_target,
      block,
      position: row.position,
      pinnedByActorId: row.pinned_by_actor_id,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  private createReceipt(
    action: 'pin' | 'update' | 'unpin',
    widgetId: string,
    sessionId: string,
  ): PinnedWidgetReceipt {
    const timestamp = this.clock().toISOString();
    const payload = `${action}:${widgetId}:${sessionId}:${timestamp}`;
    const signature = crypto.createHash('sha256').update(payload).digest('hex');
    const receiptId = `rcpt_widget_${signature.slice(0, 16)}`;

    return {
      receiptId,
      action,
      widgetId,
      sessionId,
      timestamp,
      signature,
    };
  }

  public async pinWidget(input: PinWidgetInput): Promise<PinnedWidgetReceipt> {
    const widgetId = input.widgetId?.trim() || `widget_${crypto.randomBytes(8).toString('hex')}`;
    const surfaceTarget = input.surfaceTarget?.trim().toLowerCase() || 'all';
    const pinnedByActorId = input.pinnedByActorId?.trim() || 'operator';
    const position = typeof input.position === 'number' ? input.position : 0;
    const nowIso = this.clock().toISOString();
    const blockJson = JSON.stringify(input.block);

    const stmt = this.db.prepare(`
      INSERT INTO zavorth_pinned_widgets (
        widget_id,
        session_id,
        surface_target,
        block_json,
        position,
        pinned_by_actor_id,
        created_at,
        updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(widget_id) DO UPDATE SET
        block_json = excluded.block_json,
        position = excluded.position,
        updated_at = excluded.updated_at
    `);

    stmt.run(
      widgetId,
      input.sessionId,
      surfaceTarget,
      blockJson,
      position,
      pinnedByActorId,
      nowIso,
      nowIso,
    );

    return this.createReceipt('pin', widgetId, input.sessionId);
  }

  public async updateWidget(
    widgetId: string,
    block: SurfaceBlock,
  ): Promise<PinnedWidgetReceipt | null> {
    const existing = this.db
      .prepare('SELECT session_id FROM zavorth_pinned_widgets WHERE widget_id = ?')
      .get(widgetId) as { session_id: string } | undefined;

    if (!existing) {
      return null;
    }

    const nowIso = this.clock().toISOString();
    const blockJson = JSON.stringify(block);

    const stmt = this.db.prepare(`
      UPDATE zavorth_pinned_widgets
      SET block_json = ?,
          updated_at = ?
      WHERE widget_id = ?
    `);

    stmt.run(blockJson, nowIso, widgetId);

    return this.createReceipt('update', widgetId, existing.session_id);
  }

  public async unpinWidget(widgetId: string): Promise<PinnedWidgetReceipt | null> {
    const existing = this.db
      .prepare('SELECT session_id FROM zavorth_pinned_widgets WHERE widget_id = ?')
      .get(widgetId) as { session_id: string } | undefined;

    if (!existing) {
      return null;
    }

    const stmt = this.db.prepare('DELETE FROM zavorth_pinned_widgets WHERE widget_id = ?');
    stmt.run(widgetId);

    return this.createReceipt('unpin', widgetId, existing.session_id);
  }

  public async listPinnedWidgets(
    sessionId: string,
    surfaceTarget?: string,
  ): Promise<readonly PinnedWidget[]> {
    let rows: SqliteWidgetRow[];

    if (surfaceTarget && surfaceTarget !== 'all') {
      const stmt = this.db.prepare(`
        SELECT * FROM zavorth_pinned_widgets
        WHERE session_id = ? AND (surface_target = 'all' OR surface_target = ?)
        ORDER BY position ASC, created_at ASC
      `);
      rows = stmt.all(sessionId, surfaceTarget.toLowerCase()) as SqliteWidgetRow[];
    } else {
      const stmt = this.db.prepare(`
        SELECT * FROM zavorth_pinned_widgets
        WHERE session_id = ?
        ORDER BY position ASC, created_at ASC
      `);
      rows = stmt.all(sessionId) as SqliteWidgetRow[];
    }

    return rows.map((row) => this.mapRowToWidget(row));
  }

  private mapRowToWidgetState(row: SqliteWidgetStateRow): WidgetStateRecord {
    let state: Record<string, unknown>;
    try {
      state = JSON.parse(row.state_json) as Record<string, unknown>;
    } catch {
      state = {};
    }
    return {
      widgetId: row.widget_id,
      sessionId: row.session_id,
      tenantId: row.tenant_id,
      state,
      version: row.version,
      updatedAt: row.updated_at,
      expiresAt: row.expires_at ?? null,
    };
  }

  public isSpillover(): boolean {
    return this.spilloverActive;
  }

  public activateSpillover(): void {
    this.spilloverActive = true;
  }

  private buildFallbackKey(widgetId: string, sessionId: string, tenantId: string): string {
    return `${tenantId}:${sessionId}:${widgetId}`;
  }

  private setWidgetStateInMemory(
    input: SetWidgetStateInput,
    tenantId: string,
    nowIso: string,
    expiresAtIso: string | null,
  ): WidgetStateRecord {
    const key = this.buildFallbackKey(input.widgetId, input.sessionId, tenantId);
    const existing = this.inMemoryStateFallback.get(key);

    if (existing) {
      if (input.expectedVersion !== undefined && existing.version !== input.expectedVersion) {
        throw new WidgetStateVersionConflictError(input.widgetId, existing.version, input.expectedVersion);
      }
      const record: WidgetStateRecord = {
        widgetId: input.widgetId,
        sessionId: input.sessionId,
        tenantId,
        state: input.state,
        version: existing.version + 1,
        updatedAt: nowIso,
        expiresAt: expiresAtIso,
      };
      this.inMemoryStateFallback.set(key, record);
      return record;
    }

    if (input.expectedVersion !== undefined && input.expectedVersion !== 0) {
      throw new WidgetStateVersionConflictError(input.widgetId, 0, input.expectedVersion);
    }
    const record: WidgetStateRecord = {
      widgetId: input.widgetId,
      sessionId: input.sessionId,
      tenantId,
      state: input.state,
      version: 1,
      updatedAt: nowIso,
      expiresAt: expiresAtIso,
    };
    this.inMemoryStateFallback.set(key, record);
    return record;
  }

  private patchWidgetStateInMemory(
    input: PatchWidgetStateInput,
    tenantId: string,
    nowIso: string,
  ): WidgetStateRecord {
    const key = this.buildFallbackKey(input.widgetId, input.sessionId, tenantId);
    const existing = this.inMemoryStateFallback.get(key);

    let currentState: Record<string, unknown> = {};
    let nextVersion = 1;
    let expiresAtIso: string | null = null;

    if (existing) {
      if (input.expectedVersion !== undefined && existing.version !== input.expectedVersion) {
        throw new WidgetStateVersionConflictError(input.widgetId, existing.version, input.expectedVersion);
      }
      currentState = existing.state;
      nextVersion = existing.version + 1;
      expiresAtIso =
        typeof input.ttlMs === 'number' && input.ttlMs > 0
          ? new Date(this.clock().getTime() + input.ttlMs).toISOString()
          : (existing.expiresAt ?? null);
    } else {
      if (input.expectedVersion !== undefined && input.expectedVersion !== 0) {
        throw new WidgetStateVersionConflictError(input.widgetId, 0, input.expectedVersion);
      }
      nextVersion = 1;
      expiresAtIso =
        typeof input.ttlMs === 'number' && input.ttlMs > 0
          ? new Date(this.clock().getTime() + input.ttlMs).toISOString()
          : null;
    }

    const mergedState = { ...currentState, ...input.patch };
    const serialized = JSON.stringify(mergedState);
    const byteSize = Buffer.byteLength(serialized, 'utf8');

    if (byteSize > MAX_WIDGET_STATE_BYTES) {
      throw new WidgetStatePayloadTooLargeError(input.widgetId, byteSize, MAX_WIDGET_STATE_BYTES);
    }

    const record: WidgetStateRecord = {
      widgetId: input.widgetId,
      sessionId: input.sessionId,
      tenantId,
      state: mergedState,
      version: nextVersion,
      updatedAt: nowIso,
      expiresAt: expiresAtIso,
    };
    this.inMemoryStateFallback.set(key, record);
    return record;
  }

  private getWidgetStateFromMemory(
    widgetId: string,
    sessionId: string,
    tenantId: string,
  ): WidgetStateRecord | null {
    const key = this.buildFallbackKey(widgetId, sessionId, tenantId);
    const record = this.inMemoryStateFallback.get(key);
    if (!record) return null;

    if (record.expiresAt && new Date(record.expiresAt).getTime() <= this.clock().getTime()) {
      this.inMemoryStateFallback.delete(key);
      return null;
    }
    return record;
  }

  private deleteSessionStatesFromMemory(sessionId: string, tenantId: string): number {
    let deleted = 0;
    for (const [key, record] of this.inMemoryStateFallback.entries()) {
      if (record.sessionId === sessionId && record.tenantId === tenantId) {
        this.inMemoryStateFallback.delete(key);
        deleted += 1;
      }
    }
    return deleted;
  }

  public async getWidgetState(
    widgetId: string,
    sessionId: string,
    tenantId = 'default',
  ): Promise<WidgetStateRecord | null> {
    if (this.spilloverActive) {
      return this.getWidgetStateFromMemory(widgetId, sessionId, tenantId);
    }

    try {
      const row = this.db
        .prepare('SELECT * FROM zavorth_widget_state WHERE widget_id = ? AND session_id = ? AND tenant_id = ?')
        .get(widgetId, sessionId, tenantId) as SqliteWidgetStateRow | undefined;

      if (!row) {
        return this.getWidgetStateFromMemory(widgetId, sessionId, tenantId);
      }

      if (row.expires_at && new Date(row.expires_at).getTime() <= this.clock().getTime()) {
        this.db
          .prepare('DELETE FROM zavorth_widget_state WHERE widget_id = ? AND session_id = ? AND tenant_id = ?')
          .run(widgetId, sessionId, tenantId);
        return null;
      }

      return this.mapRowToWidgetState(row);
    } catch (err: unknown) {
      logger.warn('[SurfaceWidgetStore] SQLite error during getWidgetState, reading from in-memory spillover', {
        widgetId,
        error: err instanceof Error ? err.message : String(err),
      });
      this.spilloverActive = true;
      return this.getWidgetStateFromMemory(widgetId, sessionId, tenantId);
    }
  }

  public async setWidgetState(input: SetWidgetStateInput): Promise<WidgetStateRecord> {
    const tenantId = input.tenantId?.trim() || 'default';
    const nowIso = this.clock().toISOString();
    const expiresAtIso =
      typeof input.ttlMs === 'number' && input.ttlMs > 0
        ? new Date(this.clock().getTime() + input.ttlMs).toISOString()
        : null;
    const serialized = JSON.stringify(input.state);
    const byteSize = Buffer.byteLength(serialized, 'utf8');

    if (byteSize > MAX_WIDGET_STATE_BYTES) {
      throw new WidgetStatePayloadTooLargeError(input.widgetId, byteSize, MAX_WIDGET_STATE_BYTES);
    }

    if (this.spilloverActive) {
      return this.setWidgetStateInMemory(input, tenantId, nowIso, expiresAtIso);
    }

    try {
      const runTx = this.db.transaction(() => {
        const existing = this.db
          .prepare('SELECT * FROM zavorth_widget_state WHERE widget_id = ? AND session_id = ? AND tenant_id = ?')
          .get(input.widgetId, input.sessionId, tenantId) as SqliteWidgetStateRow | undefined;

        if (existing) {
          if (input.expectedVersion !== undefined && existing.version !== input.expectedVersion) {
            throw new WidgetStateVersionConflictError(input.widgetId, existing.version, input.expectedVersion);
          }
          const nextVersion = existing.version + 1;
          this.db
            .prepare(
              'UPDATE zavorth_widget_state SET state_json = ?, version = ?, updated_at = ?, expires_at = ? WHERE widget_id = ? AND session_id = ? AND tenant_id = ?',
            )
            .run(serialized, nextVersion, nowIso, expiresAtIso, input.widgetId, input.sessionId, tenantId);

          return {
            widgetId: input.widgetId,
            sessionId: input.sessionId,
            tenantId,
            state: input.state,
            version: nextVersion,
            updatedAt: nowIso,
            expiresAt: expiresAtIso,
          };
        } else {
          if (input.expectedVersion !== undefined && input.expectedVersion !== 0) {
            throw new WidgetStateVersionConflictError(input.widgetId, 0, input.expectedVersion);
          }
          const initialVersion = 1;
          this.db
            .prepare(
              'INSERT INTO zavorth_widget_state (widget_id, session_id, tenant_id, state_json, version, updated_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
            )
            .run(input.widgetId, input.sessionId, tenantId, serialized, initialVersion, nowIso, expiresAtIso);

          return {
            widgetId: input.widgetId,
            sessionId: input.sessionId,
            tenantId,
            state: input.state,
            version: initialVersion,
            updatedAt: nowIso,
            expiresAt: expiresAtIso,
          };
        }
      });

      return runTx();
    } catch (err: unknown) {
      if (
        err instanceof WidgetStateVersionConflictError ||
        err instanceof WidgetStatePayloadTooLargeError
      ) {
        throw err;
      }
      logger.warn('[SurfaceWidgetStore] SQLite error during setWidgetState, activating in-memory spillover', {
        widgetId: input.widgetId,
        error: err instanceof Error ? err.message : String(err),
      });
      this.spilloverActive = true;
      return this.setWidgetStateInMemory(input, tenantId, nowIso, expiresAtIso);
    }
  }

  public async patchWidgetState(input: PatchWidgetStateInput): Promise<WidgetStateRecord> {
    const tenantId = input.tenantId?.trim() || 'default';
    const nowIso = this.clock().toISOString();

    if (this.spilloverActive) {
      return this.patchWidgetStateInMemory(input, tenantId, nowIso);
    }

    try {
      const runTx = this.db.transaction(() => {
        const existing = this.db
          .prepare('SELECT * FROM zavorth_widget_state WHERE widget_id = ? AND session_id = ? AND tenant_id = ?')
          .get(input.widgetId, input.sessionId, tenantId) as SqliteWidgetStateRow | undefined;

        let currentState: Record<string, unknown> = {};
        let nextVersion = 1;
        let expiresAtIso: string | null = null;

        if (existing) {
          if (input.expectedVersion !== undefined && existing.version !== input.expectedVersion) {
            throw new WidgetStateVersionConflictError(input.widgetId, existing.version, input.expectedVersion);
          }
          try {
            currentState = JSON.parse(existing.state_json) as Record<string, unknown>;
          } catch {
            currentState = {};
          }
          nextVersion = existing.version + 1;
          expiresAtIso =
            typeof input.ttlMs === 'number' && input.ttlMs > 0
              ? new Date(this.clock().getTime() + input.ttlMs).toISOString()
              : (existing.expires_at ?? null);
        } else {
          if (input.expectedVersion !== undefined && input.expectedVersion !== 0) {
            throw new WidgetStateVersionConflictError(input.widgetId, 0, input.expectedVersion);
          }
          nextVersion = 1;
          expiresAtIso =
            typeof input.ttlMs === 'number' && input.ttlMs > 0
              ? new Date(this.clock().getTime() + input.ttlMs).toISOString()
              : null;
        }

        const mergedState = { ...currentState, ...input.patch };
        const serialized = JSON.stringify(mergedState);
        const byteSize = Buffer.byteLength(serialized, 'utf8');

        if (byteSize > MAX_WIDGET_STATE_BYTES) {
          throw new WidgetStatePayloadTooLargeError(input.widgetId, byteSize, MAX_WIDGET_STATE_BYTES);
        }

        if (existing) {
          this.db
            .prepare(
              'UPDATE zavorth_widget_state SET state_json = ?, version = ?, updated_at = ?, expires_at = ? WHERE widget_id = ? AND session_id = ? AND tenant_id = ?',
            )
            .run(serialized, nextVersion, nowIso, expiresAtIso, input.widgetId, input.sessionId, tenantId);
        } else {
          this.db
            .prepare(
              'INSERT INTO zavorth_widget_state (widget_id, session_id, tenant_id, state_json, version, updated_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
            )
            .run(input.widgetId, input.sessionId, tenantId, serialized, nextVersion, nowIso, expiresAtIso);
        }

        return {
          widgetId: input.widgetId,
          sessionId: input.sessionId,
          tenantId,
          state: mergedState,
          version: nextVersion,
          updatedAt: nowIso,
          expiresAt: expiresAtIso,
        };
      });

      return runTx();
    } catch (err: unknown) {
      if (
        err instanceof WidgetStateVersionConflictError ||
        err instanceof WidgetStatePayloadTooLargeError
      ) {
        throw err;
      }
      logger.warn('[SurfaceWidgetStore] SQLite error during patchWidgetState, activating in-memory spillover', {
        widgetId: input.widgetId,
        error: err instanceof Error ? err.message : String(err),
      });
      this.spilloverActive = true;
      return this.patchWidgetStateInMemory(input, tenantId, nowIso);
    }
  }

  public async deleteWidgetState(
    widgetId: string,
    sessionId: string,
    tenantId = 'default',
  ): Promise<boolean> {
    const key = this.buildFallbackKey(widgetId, sessionId, tenantId);
    this.inMemoryStateFallback.delete(key);

    try {
      const info = this.db
        .prepare('DELETE FROM zavorth_widget_state WHERE widget_id = ? AND session_id = ? AND tenant_id = ?')
        .run(widgetId, sessionId, tenantId);

      return info.changes > 0;
    } catch (err: unknown) {
      logger.warn('[SurfaceWidgetStore] SQLite error during deleteWidgetState, falling back to memory delete', {
        widgetId,
        error: err instanceof Error ? err.message : String(err),
      });
      this.spilloverActive = true;
      return true;
    }
  }

  public async deleteSessionStates(
    sessionId: string,
    tenantId = 'default',
  ): Promise<number> {
    let deletedCount = this.deleteSessionStatesFromMemory(sessionId, tenantId);

    try {
      const info = this.db
        .prepare('DELETE FROM zavorth_widget_state WHERE session_id = ? AND tenant_id = ?')
        .run(sessionId, tenantId);

      deletedCount += info.changes;
    } catch (err: unknown) {
      logger.warn('[SurfaceWidgetStore] SQLite error during deleteSessionStates, falling back to memory delete', {
        sessionId,
        error: err instanceof Error ? err.message : String(err),
      });
      this.spilloverActive = true;
    }

    return deletedCount;
  }

  public async listWidgetStates(
    sessionId: string,
    tenantId = 'default',
  ): Promise<readonly WidgetStateRecord[]> {
    const nowIso = this.clock().toISOString();
    const rows = this.db
      .prepare(
        'SELECT * FROM zavorth_widget_state WHERE session_id = ? AND tenant_id = ? AND (expires_at IS NULL OR expires_at > ?) ORDER BY updated_at DESC',
      )
      .all(sessionId, tenantId, nowIso) as SqliteWidgetStateRow[];

    return rows.map((row) => this.mapRowToWidgetState(row));
  }

  public pruneExpiredStates(): number {
    const nowIso = this.clock().toISOString();
    const info = this.db
      .prepare('DELETE FROM zavorth_widget_state WHERE expires_at IS NOT NULL AND expires_at <= ?')
      .run(nowIso);
    return info.changes;
  }

  public close(): void {
    this.inMemoryStateFallback.clear();
    try {
      this.db.close();
    } catch (error: unknown) {
      logger.warn('[SurfaceWidgetStore] Error closing database:', error);
    }
  }
}
