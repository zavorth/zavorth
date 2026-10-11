import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import DatabaseLib, { type Database as SQLiteDatabase } from 'better-sqlite3';
import { logger } from '../../../../logger.js';
import type {
  CreateIntentionInput,
  IProspectiveIntentionStore,
  IntentionQueryFilter,
  IntentionTrigger,
  IntentionTriggerEvaluationContext,
  ProspectiveIntention,
} from '../../../../contracts/memory/ProspectiveIntentionContract.js';

interface IntentionRow {
  id: string;
  description: string;
  trigger_type: string;
  trigger_payload: string;
  status: string;
  is_incognito: number;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
  action_payload: string | null;
  metadata: string | null;
}

export class ProspectiveIntentionStore implements IProspectiveIntentionStore {
  private readonly db: SQLiteDatabase;
  private readonly incognitoIntentions = new Map<string, ProspectiveIntention>();
  private readonly clock: () => Date;

  constructor(dbOrPath?: SQLiteDatabase | string, options: { clock?: () => Date } = {}) {
    this.clock = options.clock ?? (() => new Date());

    if (dbOrPath && typeof dbOrPath === 'object') {
      this.db = dbOrPath;
    } else {
      const dbPath =
        typeof dbOrPath === 'string'
          ? dbOrPath
          : path.join(process.cwd(), 'data', 'runtime', 'prospective-intentions.db');

      if (dbPath !== ':memory:') {
        fs.mkdirSync(path.dirname(dbPath), { recursive: true });
      }

      this.db = new DatabaseLib(dbPath);
    }

    this.initSchema();
  }

  private initSchema(): void {
    try {
      this.db.exec(`
        CREATE TABLE IF NOT EXISTS prospective_intentions (
          id TEXT PRIMARY KEY,
          description TEXT NOT NULL,
          trigger_type TEXT NOT NULL,
          trigger_payload TEXT NOT NULL,
          status TEXT NOT NULL,
          is_incognito INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          completed_at TEXT,
          action_payload TEXT,
          metadata TEXT
        );
        CREATE INDEX IF NOT EXISTS idx_prospective_intentions_status
          ON prospective_intentions (status);
        CREATE INDEX IF NOT EXISTS idx_prospective_intentions_type
          ON prospective_intentions (trigger_type);
      `);
    } catch (error: unknown) {
      logger.error('[ProspectiveIntentionStore] Failed to initialize schema:', error);
      throw error;
    }
  }

  public async createIntention(input: CreateIntentionInput): Promise<ProspectiveIntention> {
    const now = this.clock().toISOString();
    const id = `intention_${crypto.randomBytes(8).toString('hex')}`;
    const isIncognito = Boolean(input.isIncognito);

    const intention: ProspectiveIntention = {
      id,
      description: input.description,
      trigger: input.trigger,
      status: 'pending',
      isIncognito,
      createdAt: now,
      updatedAt: now,
      completedAt: null,
      actionPayload: input.actionPayload || null,
      metadata: input.metadata || {},
    };

    if (isIncognito) {
      this.incognitoIntentions.set(id, intention);
      return intention;
    }

    try {
      const stmt = this.db.prepare(`
        INSERT INTO prospective_intentions (
          id, description, trigger_type, trigger_payload, status,
          is_incognito, created_at, updated_at, completed_at, action_payload, metadata
        ) VALUES (
          @id, @description, @trigger_type, @trigger_payload, @status,
          @is_incognito, @created_at, @updated_at, @completed_at, @action_payload, @metadata
        )
      `);

      stmt.run({
        id: intention.id,
        description: intention.description,
        trigger_type: intention.trigger.type,
        trigger_payload: JSON.stringify(intention.trigger),
        status: intention.status,
        is_incognito: 0,
        created_at: intention.createdAt,
        updated_at: intention.updatedAt,
        completed_at: null,
        action_payload: intention.actionPayload ? JSON.stringify(intention.actionPayload) : null,
        metadata: intention.metadata ? JSON.stringify(intention.metadata) : null,
      });

      return intention;
    } catch (error: unknown) {
      logger.error('[ProspectiveIntentionStore] Failed to insert intention:', error);
      throw error;
    }
  }

  public async getIntention(id: string): Promise<ProspectiveIntention | null> {
    const incognito = this.incognitoIntentions.get(id);
    if (incognito) {
      return incognito;
    }

    try {
      const stmt = this.db.prepare('SELECT * FROM prospective_intentions WHERE id = ?');
      const row = stmt.get(id) as IntentionRow | undefined;
      return row ? this.mapRow(row) : null;
    } catch (error: unknown) {
      logger.error(`[ProspectiveIntentionStore] Failed to fetch intention ${id}:`, error);
      throw error;
    }
  }

  public async listIntentions(filter: IntentionQueryFilter = {}): Promise<readonly ProspectiveIntention[]> {
    const results: ProspectiveIntention[] = [];

    if (filter.includeIncognito) {
      for (const incognito of this.incognitoIntentions.values()) {
        if (!filter.status || incognito.status === filter.status) {
          results.push(incognito);
        }
      }
    }

    try {
      let query = 'SELECT * FROM prospective_intentions';
      const params: unknown[] = [];

      if (filter.status) {
        query += ' WHERE status = ?';
        params.push(filter.status);
      }

      query += ' ORDER BY created_at DESC';

      const stmt = this.db.prepare(query);
      const rows = stmt.all(...params) as IntentionRow[];
      for (const row of rows) {
        results.push(this.mapRow(row));
      }

      return results;
    } catch (error: unknown) {
      logger.error('[ProspectiveIntentionStore] Failed to list intentions:', error);
      throw error;
    }
  }

  public async getPendingTriggeredIntentions(
    context: IntentionTriggerEvaluationContext,
  ): Promise<readonly ProspectiveIntention[]> {
    const allPending = await this.listIntentions({
      status: 'pending',
      includeIncognito: context.includeIncognito ?? true,
    });

    const now = context.currentTime ?? this.clock();
    const activeEvents = new Set((context.events || []).map((e) => e.toLowerCase()));
    const contextTextLower = (context.contextText || '').toLowerCase();

    const triggered: ProspectiveIntention[] = [];

    for (const item of allPending) {
      if (this.evaluateTrigger(item.trigger, now, activeEvents, contextTextLower)) {
        triggered.push(item);
      }
    }

    return triggered;
  }

  public async markCompleted(id: string): Promise<boolean> {
    const incognito = this.incognitoIntentions.get(id);
    const now = this.clock().toISOString();

    if (incognito) {
      this.incognitoIntentions.set(id, {
        ...incognito,
        status: 'completed',
        updatedAt: now,
        completedAt: now,
      });
      return true;
    }

    try {
      const stmt = this.db.prepare(`
        UPDATE prospective_intentions
        SET status = 'completed', updated_at = ?, completed_at = ?
        WHERE id = ?
      `);
      const result = stmt.run(now, now, id);
      return result.changes > 0;
    } catch (error: unknown) {
      logger.error(`[ProspectiveIntentionStore] Failed to mark completed ${id}:`, error);
      throw error;
    }
  }

  public async cancelIntention(id: string): Promise<boolean> {
    const incognito = this.incognitoIntentions.get(id);
    const now = this.clock().toISOString();

    if (incognito) {
      this.incognitoIntentions.set(id, {
        ...incognito,
        status: 'cancelled',
        updatedAt: now,
      });
      return true;
    }

    try {
      const stmt = this.db.prepare(`
        UPDATE prospective_intentions
        SET status = 'cancelled', updated_at = ?
        WHERE id = ?
      `);
      const result = stmt.run(now, id);
      return result.changes > 0;
    } catch (error: unknown) {
      logger.error(`[ProspectiveIntentionStore] Failed to cancel intention ${id}:`, error);
      throw error;
    }
  }

  public async clearIncognitoSession(): Promise<number> {
    const count = this.incognitoIntentions.size;
    this.incognitoIntentions.clear();
    return count;
  }

  public close(): void {
    try {
      this.db.close();
    } catch (error: unknown) {
      logger.warn('[ProspectiveIntentionStore] Error closing database:', error);
    }
  }

  private evaluateTrigger(
    trigger: IntentionTrigger,
    now: Date,
    events: Set<string>,
    contextText: string,
  ): boolean {
    switch (trigger.type) {
      case 'time': {
        if (!trigger.timeThreshold) {
          return false;
        }
        const thresholdTime = Date.parse(trigger.timeThreshold);
        if (Number.isNaN(thresholdTime)) {
          return false;
        }
        return now.getTime() >= thresholdTime;
      }
      case 'event': {
        if (!trigger.eventName) {
          return false;
        }
        return events.has(trigger.eventName.toLowerCase());
      }
      case 'context': {
        if (!trigger.contextKeywords || trigger.contextKeywords.length === 0) {
          return false;
        }
        return trigger.contextKeywords.some((kw) =>
          contextText.includes(kw.toLowerCase()),
        );
      }
      default:
        return false;
    }
  }

  private mapRow(row: IntentionRow): ProspectiveIntention {
    const trigger = JSON.parse(row.trigger_payload) as IntentionTrigger;
    const actionPayload = row.action_payload
      ? (JSON.parse(row.action_payload) as Record<string, unknown>)
      : null;
    const metadata = row.metadata
      ? (JSON.parse(row.metadata) as Record<string, unknown>)
      : undefined;

    return {
      id: row.id,
      description: row.description,
      trigger,
      status: row.status as ProspectiveIntention['status'],
      isIncognito: Boolean(row.is_incognito),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      completedAt: row.completed_at,
      actionPayload,
      metadata,
    };
  }
}
