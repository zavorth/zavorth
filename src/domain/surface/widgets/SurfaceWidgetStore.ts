import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import BetterSqlite3 from 'better-sqlite3';
import type { SurfaceBlock } from '../application/surface-response/SurfaceResponseContract.js';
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

export class SurfaceWidgetStore {
  private readonly db: BetterSqlite3.Database;
  private readonly clock: () => Date;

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
    `);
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

  public close(): void {
    try {
      this.db.close();
    } catch (error: unknown) {
      logger.warn('[SurfaceWidgetStore] Error closing database:', error);
    }
  }
}
