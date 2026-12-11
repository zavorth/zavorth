import { Database } from '../../../../shared/infrastructure/storage/Database.js';
import type { Database as SQLiteDatabase } from 'better-sqlite3';
import { randomUUID } from 'crypto';
import {
  ActivityInsights,
  ActorSpendSummary,
  ConsolidatedTelemetryMetrics,
  HeatmapDayCell,
  HeatmapGridResponse,
  TelemetryLedgerRecord,
  ToolUsageStat,
  UsageActivityDashboardPayload,
} from '../../../../contracts/telemetry/TelemetryLedgerContract.js';
import type {
  CanonicalProviderEvent,
  CanonicalTokenUsage,
  CostBreakdown,
  PricingSnapshot,
  ProviderAttemptKind,
  CanonicalRouteReceipt,
  CanonicalEventQuery,
  CanonicalEventAggregation,
} from '../../../../contracts/runtime/model/index.js';
import { resolveCategoryFromCapabilities } from './ToolCategoryResolver.js';
import { resolveDefaultAgentToolSecurityDefinition } from '../../../security/AgentToolSecurityCatalog.js';
import { logger } from '../../../../logger.js';

type CanonicalProviderEventRow = {
  contract_version: CanonicalProviderEvent['contractVersion'];
  source: string;
  source_event_id: string;
  provider_name: string;
  model_name: string | null;
  attempt_kind: CanonicalProviderEvent['attemptKind'];
  attempt_number: number;
  fallback: number;
  route_receipt_json: string;
  request_id: string;
  run_id: string | null;
  session_id: string | null;
  turn_id: string | null;
  provider_request_id: string | null;
  tokens_input_count: number;
  tokens_input_origin: CanonicalTokenUsage['input']['origin'];
  tokens_output_count: number;
  tokens_output_origin: CanonicalTokenUsage['output']['origin'];
  tokens_cache_read_count: number | null;
  tokens_cache_read_origin: CanonicalTokenUsage['input']['origin'] | null;
  tokens_cache_write_count: number | null;
  tokens_cache_write_origin: CanonicalTokenUsage['input']['origin'] | null;
  tokens_reasoning_count: number | null;
  tokens_reasoning_origin: CanonicalTokenUsage['input']['origin'] | null;
  cost_input_micro_usd: number;
  cost_output_micro_usd: number;
  cost_total_micro_usd: number;
  cost_cache_read_micro_usd: number | null;
  cost_cache_write_micro_usd: number | null;
  cost_reasoning_micro_usd: number | null;
  pricing_state: CostBreakdown['pricingState'];
  pricing_snapshot_json: string;
  started_at: string;
  completed_at: string | null;
  duration_ms: number | null;
  status: CanonicalProviderEvent['status'];
  error: string | null;
};

interface TelemetryDbClient {
  run(sql: string, params?: unknown[]): void;
  get<T = Record<string, unknown>>(sql: string, params?: unknown[]): T | undefined;
  all<T = Record<string, unknown>>(sql: string, params?: unknown[]): T[];
}

/** Canonical provider event capture port implementation — ADR-010. */
export interface CanonicalEventCapturePort {
  captureEvent(event: Omit<CanonicalProviderEvent, 'sourceEventId'>): Promise<string>;
  completeEvent(sourceEventId: string, update: {
    status: 'succeeded' | 'failed';
    providerRequestId?: string;
    tokens?: CanonicalTokenUsage;
    cost?: CostBreakdown;
    completedAt: string;
    durationMs: number;
    error?: string;
  }): Promise<void>;
}

export interface TelemetryLedgerOptions {
  database?: Database;
  rawDb?: SQLiteDatabase;
  onRecord?: (record: TelemetryLedgerRecord & { id: number }) => void;
}

export class TelemetryLedgerService {
  private customDb?: Database;
  private customRawDb?: SQLiteDatabase;
  private onRecord?: TelemetryLedgerOptions['onRecord'];
  private initialized = false;

  /**
   * Dependency injection is the only supported construction path. There is no
   * process-long singleton: callers that want shared state pass the same
   * instance down explicitly. This keeps the service deterministic under tests
   * and composable under future multi-instance runtimes.
   */
  constructor(options?: TelemetryLedgerOptions) {
    if (options?.database) {
      this.customDb = options.database;
    }
    if (options?.rawDb) {
      this.customRawDb = options.rawDb;
    }
    if (options?.onRecord) {
      this.onRecord = options.onRecord;
    }
  }

  private async getDb(): Promise<TelemetryDbClient> {
    if (this.customRawDb) {
      const raw = this.customRawDb;
      return {
        run: (sql: string, params: unknown[] = []) => {
          raw.prepare(sql).run(...params);
        },
        get: <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => {
          return raw.prepare(sql).get(...params) as T | undefined;
        },
        all: <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => {
          return raw.prepare(sql).all(...params) as T[];
        },
      };
    }
    if (this.customDb) {
      return this.customDb;
    }
    return Database.getInstance();
  }

  public async initialize(): Promise<void> {
    if (this.initialized) return;
    const db = await this.getDb();
    db.run(`
      CREATE TABLE IF NOT EXISTS zavorth_telemetry_ledger (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id TEXT NOT NULL,
        turn_id TEXT NOT NULL,
        prompt_tokens INTEGER NOT NULL,
        completion_tokens INTEGER NOT NULL,
        total_tokens INTEGER NOT NULL,
        cost_usd REAL NOT NULL DEFAULT 0.0,
        tools_invoked_json TEXT NOT NULL DEFAULT '[]',
        reasoning_effort TEXT,
        fast_mode INTEGER NOT NULL DEFAULT 0,
        actor TEXT,
        mode TEXT,
        created_at TEXT NOT NULL
      );
    `);
    const columns = db.all<{ name: string }>('PRAGMA table_info(zavorth_telemetry_ledger)');
    const columnNames = new Set(columns.map((column) => column.name));
    if (!columnNames.has('actor')) {
      db.run('ALTER TABLE zavorth_telemetry_ledger ADD COLUMN actor TEXT;');
    }
    if (!columnNames.has('mode')) {
      db.run('ALTER TABLE zavorth_telemetry_ledger ADD COLUMN mode TEXT;');
    }
    db.run('CREATE INDEX IF NOT EXISTS idx_telemetry_created_at ON zavorth_telemetry_ledger(created_at);');
    db.run('CREATE INDEX IF NOT EXISTS idx_telemetry_session_id ON zavorth_telemetry_ledger(session_id);');
    
    // ADR-010: Canonical provider events table
    db.run(`
      CREATE TABLE IF NOT EXISTS zavorth_canonical_provider_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        contract_version TEXT NOT NULL,
        source TEXT NOT NULL,
        source_event_id TEXT NOT NULL,
        provider_name TEXT NOT NULL,
        model_name TEXT,
        attempt_kind TEXT NOT NULL,
        attempt_number INTEGER NOT NULL,
        fallback INTEGER NOT NULL DEFAULT 0,
        route_receipt_json TEXT NOT NULL,
        request_id TEXT NOT NULL,
        run_id TEXT,
        session_id TEXT,
        turn_id TEXT,
        provider_request_id TEXT,
        tokens_input_count INTEGER NOT NULL DEFAULT 0,
        tokens_input_origin TEXT NOT NULL,
        tokens_output_count INTEGER NOT NULL DEFAULT 0,
        tokens_output_origin TEXT NOT NULL,
        tokens_cache_read_count INTEGER,
        tokens_cache_read_origin TEXT,
        tokens_cache_write_count INTEGER,
        tokens_cache_write_origin TEXT,
        tokens_reasoning_count INTEGER,
        tokens_reasoning_origin TEXT,
        cost_input_micro_usd INTEGER NOT NULL DEFAULT 0,
        cost_output_micro_usd INTEGER NOT NULL DEFAULT 0,
        cost_cache_read_micro_usd INTEGER,
        cost_cache_write_micro_usd INTEGER,
        cost_reasoning_micro_usd INTEGER,
        cost_total_micro_usd INTEGER NOT NULL DEFAULT 0,
        pricing_state TEXT NOT NULL,
        pricing_snapshot_json TEXT NOT NULL,
        started_at TEXT NOT NULL,
        completed_at TEXT,
        duration_ms INTEGER,
        status TEXT NOT NULL,
        error TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
    `);
    // Unique constraint on (source, source_event_id) for idempotency
    db.run(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_canonical_events_source_event_id 
      ON zavorth_canonical_provider_events(source, source_event_id);
    `);
    // Indexes for common queries
    db.run('CREATE INDEX IF NOT EXISTS idx_canonical_events_provider ON zavorth_canonical_provider_events(provider_name);');
    db.run('CREATE INDEX IF NOT EXISTS idx_canonical_events_session ON zavorth_canonical_provider_events(session_id);');
    db.run('CREATE INDEX IF NOT EXISTS idx_canonical_events_started ON zavorth_canonical_provider_events(started_at);');
    db.run('CREATE INDEX IF NOT EXISTS idx_canonical_events_status ON zavorth_canonical_provider_events(status);');
    db.run('CREATE INDEX IF NOT EXISTS idx_canonical_events_attempt_kind ON zavorth_canonical_provider_events(attempt_kind);');
    
    this.initialized = true;
  }

  public async recordTurn(record: Omit<TelemetryLedgerRecord, 'id'>): Promise<void> {
    await this.initialize();
    const db = await this.getDb();
    const stored: Omit<TelemetryLedgerRecord, 'id'> = {
      sessionId: record.sessionId,
      turnId: record.turnId,
      promptTokens: Math.max(0, Math.floor(record.promptTokens)),
      completionTokens: Math.max(0, Math.floor(record.completionTokens)),
      totalTokens: Math.max(0, Math.floor(record.totalTokens)),
      costUsd: record.costUsd || 0.0,
      toolsInvoked: record.toolsInvoked || [],
      reasoningEffort: record.reasoningEffort || 'none',
      fastMode: record.fastMode ? true : false,
      createdAt: record.createdAt || new Date().toISOString(),
    };
    if (record.actor !== undefined) {
      stored.actor = record.actor;
    }
    if (record.mode !== undefined) {
      stored.mode = record.mode;
    }
    const sql = `
      INSERT INTO zavorth_telemetry_ledger (
        session_id, turn_id, prompt_tokens, completion_tokens, total_tokens,
        cost_usd, tools_invoked_json, reasoning_effort, fast_mode, actor, mode, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;
    const params = [
      stored.sessionId,
      stored.turnId,
      stored.promptTokens,
      stored.completionTokens,
      stored.totalTokens,
      stored.costUsd,
      JSON.stringify(stored.toolsInvoked),
      stored.reasoningEffort,
      stored.fastMode ? 1 : 0,
      stored.actor ?? null,
      stored.mode ?? null,
      stored.createdAt,
    ];
    db.run(sql, params);
    this.emitRecordedTurn(db, stored);
  }

  /**
   * Capture a canonical provider event (in-flight) — ADR-010.
   * Returns the sourceEventId for correlation.
   * Uses INSERT OR IGNORE for idempotency on (source, sourceEventId).
   */
  public async captureEvent(
    event: Omit<CanonicalProviderEvent, 'sourceEventId'>
  ): Promise<string> {
    await this.initialize();
    const db = await this.getDb();
    
    const sourceEventId = randomUUID();
    const now = new Date().toISOString();
    
    const sql = `
      INSERT OR IGNORE INTO zavorth_canonical_provider_events (
        contract_version, source, source_event_id, provider_name, model_name,
        attempt_kind, attempt_number, fallback, route_receipt_json,
        request_id, run_id, session_id, turn_id,
        tokens_input_count, tokens_input_origin,
        tokens_output_count, tokens_output_origin,
        tokens_cache_read_count, tokens_cache_read_origin,
        tokens_cache_write_count, tokens_cache_write_origin,
        tokens_reasoning_count, tokens_reasoning_origin,
        cost_input_micro_usd, cost_output_micro_usd,
        cost_cache_read_micro_usd, cost_cache_write_micro_usd,
        cost_reasoning_micro_usd, cost_total_micro_usd,
        pricing_state, pricing_snapshot_json,
        started_at, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;
    
    const params = [
      event.contractVersion,
      event.source,
      sourceEventId,
      event.providerName,
      event.modelName ?? null,
      event.attemptKind,
      event.attemptNumber,
      event.fallback ? 1 : 0,
      JSON.stringify(event.routeReceipt),
      event.requestId,
      event.runId ?? null,
      event.sessionId ?? null,
      event.turnId ?? null,
      event.tokens.input.count,
      event.tokens.input.origin,
      event.tokens.output.count,
      event.tokens.output.origin,
      event.tokens.cacheRead?.count ?? null,
      event.tokens.cacheRead?.origin ?? null,
      event.tokens.cacheWrite?.count ?? null,
      event.tokens.cacheWrite?.origin ?? null,
      event.tokens.reasoning?.count ?? null,
      event.tokens.reasoning?.origin ?? null,
      event.cost.inputCost,
      event.cost.outputCost,
      event.cost.cacheReadCost ?? null,
      event.cost.cacheWriteCost ?? null,
      event.cost.reasoningCost ?? null,
      event.cost.totalMicroUsd,
      event.cost.pricingState,
      JSON.stringify(event.cost.pricingSnapshot),
      event.startedAt,
      event.status,
      now,
    ];
    
    db.run(sql, params);
    
    // Verify the insert happened (idempotency check)
    const row = db.get<{ id: number }>(
      'SELECT id FROM zavorth_canonical_provider_events WHERE source = ? AND source_event_id = ?',
      [event.source, sourceEventId]
    );
    
    if (!row) {
      throw new Error(`Failed to capture canonical event: idempotency conflict for ${event.source}/${sourceEventId}`);
    }
    
    return sourceEventId;
  }

  /**
   * Complete a canonical provider event after provider responds.
   * Updates tokens, cost, status, and completion metadata.
   */
  public async completeEvent(
    sourceEventId: string,
    update: {
      status: 'succeeded' | 'failed';
      providerRequestId?: string;
      tokens?: CanonicalTokenUsage;
      cost?: CostBreakdown;
      completedAt: string;
      durationMs: number;
      error?: string;
    }
  ): Promise<void> {
    await this.initialize();
    const db = await this.getDb();
    
    const setParts: string[] = [
      'status = ?',
      'completed_at = ?',
      'duration_ms = ?',
    ];
    const params: unknown[] = [update.status, update.completedAt, update.durationMs];
    
    if (update.providerRequestId !== undefined) {
      setParts.push('provider_request_id = ?');
      params.push(update.providerRequestId);
    }
    
    if (update.tokens) {
      setParts.push(
        'tokens_input_count = ?',
        'tokens_input_origin = ?',
        'tokens_output_count = ?',
        'tokens_output_origin = ?'
      );
      params.push(
        update.tokens.input.count,
        update.tokens.input.origin,
        update.tokens.output.count,
        update.tokens.output.origin
      );
      
      if (update.tokens.cacheRead) {
        setParts.push('tokens_cache_read_count = ?', 'tokens_cache_read_origin = ?');
        params.push(update.tokens.cacheRead.count, update.tokens.cacheRead.origin);
      }
      if (update.tokens.cacheWrite) {
        setParts.push('tokens_cache_write_count = ?', 'tokens_cache_write_origin = ?');
        params.push(update.tokens.cacheWrite.count, update.tokens.cacheWrite.origin);
      }
      if (update.tokens.reasoning) {
        setParts.push('tokens_reasoning_count = ?', 'tokens_reasoning_origin = ?');
        params.push(update.tokens.reasoning.count, update.tokens.reasoning.origin);
      }
    }
    
    if (update.cost) {
      setParts.push(
        'cost_input_micro_usd = ?',
        'cost_output_micro_usd = ?',
        'cost_total_micro_usd = ?',
        'pricing_state = ?',
        'pricing_snapshot_json = ?'
      );
      params.push(
        update.cost.inputCost,
        update.cost.outputCost,
        update.cost.totalMicroUsd,
        update.cost.pricingState,
        JSON.stringify(update.cost.pricingSnapshot)
      );
      
      if (update.cost.cacheReadCost !== undefined) {
        setParts.push('cost_cache_read_micro_usd = ?');
        params.push(update.cost.cacheReadCost);
      }
      if (update.cost.cacheWriteCost !== undefined) {
        setParts.push('cost_cache_write_micro_usd = ?');
        params.push(update.cost.cacheWriteCost);
      }
      if (update.cost.reasoningCost !== undefined) {
        setParts.push('cost_reasoning_micro_usd = ?');
        params.push(update.cost.reasoningCost);
      }
    }
    
    if (update.error !== undefined) {
      setParts.push('error = ?');
      params.push(update.error);
    }
    
    params.push(sourceEventId);
    
    const sql = `
      UPDATE zavorth_canonical_provider_events
      SET ${setParts.join(', ')}
      WHERE source_event_id = ?
    `;
    
    db.run(sql, params);
  }

  /**
   * Notifies the optional onRecord port after a successful insert. The ledger
   * is the source of truth: a broken observer must never fail the turn, so the
   * callback error is logged with context and swallowed on purpose.
   */
  private emitRecordedTurn(db: TelemetryDbClient, stored: Omit<TelemetryLedgerRecord, 'id'>): void {
    const callback = this.onRecord;
    if (!callback) {
      return;
    }
    try {
      const idRow = db.get<{ id: number | bigint }>('SELECT last_insert_rowid() AS id;');
      const id = idRow?.id;
      if (id === undefined || id === null) {
        logger.error(
          `TelemetryLedgerService: onRecord skipped for turn '${stored.turnId}' (session '${stored.sessionId}'): inserted row id could not be resolved.`
        );
        return;
      }
      callback({ ...stored, id: Number(id) });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      logger.error(
        `TelemetryLedgerService: onRecord callback failed for turn '${stored.turnId}' (session '${stored.sessionId}'): ${message}`
      );
    }
  }

  public async getSpendByActor(options?: { since?: string }): Promise<ActorSpendSummary[]> {
    await this.initialize();
    const db = await this.getDb();
    const since = options?.since;
    const sql = `
      SELECT actor, mode, COUNT(*) AS turns, SUM(total_tokens) AS totalTokens,
             COALESCE(SUM(cost_usd), 0) AS costUsd
      FROM zavorth_telemetry_ledger
      ${since ? 'WHERE created_at >= ?' : ''}
      GROUP BY actor, mode
      ORDER BY costUsd DESC, actor ASC;
    `;
    const rows = db.all<{
      actor: string | null;
      mode: string | null;
      turns: number;
      totalTokens: number;
      costUsd: number;
    }>(sql, since ? [since] : []);
    return rows.map((row) => ({
      actor: row.actor ?? null,
      mode: row.mode ?? null,
      turns: Number(row.turns ?? 0),
      totalTokens: Number(row.totalTokens ?? 0),
      costUsd: Number(row.costUsd ?? 0),
    }));
  }

  public async getConsolidatedMetrics(): Promise<ConsolidatedTelemetryMetrics> {
    await this.initialize();
    const db = await this.getDb();

    // 1. Total tokens
    const totalRow = db.get<{ sum_tokens: number }>(
      'SELECT COALESCE(SUM(total_tokens), 0) AS sum_tokens FROM zavorth_telemetry_ledger;'
    );
    const totalTokens = totalRow?.sum_tokens || 0;

    // 2. Peak daily tokens
    const peakRow = db.get<{ peak: number }>(`
      SELECT COALESCE(MAX(daily_tokens), 0) AS peak
      FROM (
        SELECT SUM(total_tokens) AS daily_tokens
        FROM zavorth_telemetry_ledger
        GROUP BY date(created_at)
      );
    `);
    const peakDailyTokens = peakRow?.peak || 0;

    // 3. Longest session duration
    const sessionRows = db.all<{ session_id: string; min_time: string; max_time: string }>(`
      SELECT session_id, MIN(created_at) AS min_time, MAX(created_at) AS max_time
      FROM zavorth_telemetry_ledger
      GROUP BY session_id
      HAVING COUNT(*) > 1;
    `);

    let longestSessionSeconds = 0;
    for (const s of sessionRows) {
      const minMs = new Date(s.min_time).getTime();
      const maxMs = new Date(s.max_time).getTime();
      const diffSec = Math.max(0, Math.floor((maxMs - minMs) / 1000));
      if (diffSec > longestSessionSeconds) {
        longestSessionSeconds = diffSec;
      }
    }

    // 4. Streaks (active and max)
    const activeDates = db.all<{ day: string }>(`
      SELECT DISTINCT date(created_at) AS day
      FROM zavorth_telemetry_ledger
      ORDER BY day ASC;
    `);

    const { currentStreakDays, maxStreakDays } = this.calculateStreaks(activeDates.map((d) => d.day));

    return {
      totalTokens,
      totalTokensFormatted: this.formatTokenCount(totalTokens),
      peakDailyTokens,
      peakDailyTokensFormatted: this.formatTokenCount(peakDailyTokens),
      longestSessionDuration: this.formatDuration(longestSessionSeconds),
      longestSessionSeconds,
      currentStreakDays,
      maxStreakDays,
    };
  }

  public async getHeatmapGrid(referenceDate: Date = new Date()): Promise<HeatmapGridResponse> {
    await this.initialize();
    const db = await this.getDb();

    // 53 weeks = 371 days
    const totalWeeks = 53;
    const totalDays = totalWeeks * 7;

    const endDate = new Date(referenceDate);
    endDate.setHours(23, 59, 59, 999);

    const startDate = new Date(endDate);
    startDate.setDate(startDate.getDate() - totalDays + 1);
    startDate.setHours(0, 0, 0, 0);

    const startIso = startDate.toISOString().slice(0, 10);
    const endIso = endDate.toISOString().slice(0, 10);

    const rows = db.all<{ day: string; daily_tokens: number }>(
      `
      SELECT date(created_at) AS day, SUM(total_tokens) AS daily_tokens
      FROM zavorth_telemetry_ledger
      WHERE date(created_at) >= ? AND date(created_at) <= ?
      GROUP BY date(created_at);
    `,
      [startIso, endIso]
    );

    const dayTokenMap = new Map<string, number>();
    const nonZeroTokens: number[] = [];

    for (const r of rows) {
      dayTokenMap.set(r.day, r.daily_tokens);
      if (r.daily_tokens > 0) {
        nonZeroTokens.push(r.daily_tokens);
      }
    }

    nonZeroTokens.sort((a, b) => a - b);
    const q1 = nonZeroTokens[Math.floor(nonZeroTokens.length * 0.25)] || 1000;
    const q2 = nonZeroTokens[Math.floor(nonZeroTokens.length * 0.50)] || 5000;
    const q3 = nonZeroTokens[Math.floor(nonZeroTokens.length * 0.80)] || 20000;

    const weeks: HeatmapDayCell[][] = [];
    const cursor = new Date(startDate);

    for (let w = 0; w < totalWeeks; w++) {
      const weekCells: HeatmapDayCell[] = [];
      for (let d = 0; d < 7; d++) {
        const dateStr = cursor.toISOString().slice(0, 10);
        const tokens = dayTokenMap.get(dateStr) || 0;
        let level: 0 | 1 | 2 | 3 | 4 = 0;
        if (tokens > 0) {
          if (tokens >= q3) level = 4;
          else if (tokens >= q2) level = 3;
          else if (tokens >= q1) level = 2;
          else level = 1;
        }
        weekCells.push({ date: dateStr, tokens, level });
        cursor.setDate(cursor.getDate() + 1);
      }
      weeks.push(weekCells);
    }

    return {
      weeks,
      totalWeeks,
      startDate: startIso,
      endDate: endIso,
    };
  }

  /**
 * Get canonical provider events for a session — used by SessionModelRouteService projection.
 * Returns completed events only (excludes in-flight).
 */

public async getCanonicalEventsBySession(sessionId: string): Promise<CanonicalProviderEvent[]> {
    await this.initialize();
    const db = await this.getDb();
    
    const rows = db.all<CanonicalProviderEventRow>(`
      SELECT * FROM zavorth_canonical_provider_events
      WHERE session_id = ? AND status != 'in-flight'
      ORDER BY started_at ASC
    `, [sessionId]);
    
    return rows.map((row) => this.mapRowToCanonicalEvent(row));
  }

  /**
   * Map database row to CanonicalProviderEvent.
   */
  private mapRowToCanonicalEvent(row: CanonicalProviderEventRow): CanonicalProviderEvent {
    const tokens: CanonicalTokenUsage = {
      input: { count: row.tokens_input_count, origin: row.tokens_input_origin },
      output: { count: row.tokens_output_count, origin: row.tokens_output_origin },
    };
    
    if (row.tokens_cache_read_count !== null && row.tokens_cache_read_count !== undefined) {
      tokens.cacheRead = { count: row.tokens_cache_read_count, origin: row.tokens_cache_read_origin ?? 'estimated' };
    }
    if (row.tokens_cache_write_count !== null && row.tokens_cache_write_count !== undefined) {
      tokens.cacheWrite = { count: row.tokens_cache_write_count, origin: row.tokens_cache_write_origin ?? 'estimated' };
    }
    if (row.tokens_reasoning_count !== null && row.tokens_reasoning_count !== undefined) {
      tokens.reasoning = { count: row.tokens_reasoning_count, origin: row.tokens_reasoning_origin ?? 'estimated' };
    }
    
    const cost: CostBreakdown = {
      inputCost: row.cost_input_micro_usd,
      outputCost: row.cost_output_micro_usd,
      totalMicroUsd: row.cost_total_micro_usd,
      pricingState: row.pricing_state,
      pricingSnapshot: JSON.parse(row.pricing_snapshot_json),
    };
    
    if (row.cost_cache_read_micro_usd !== null && row.cost_cache_read_micro_usd !== undefined) {
      cost.cacheReadCost = row.cost_cache_read_micro_usd;
    }
    if (row.cost_cache_write_micro_usd !== null && row.cost_cache_write_micro_usd !== undefined) {
      cost.cacheWriteCost = row.cost_cache_write_micro_usd;
    }
    if (row.cost_reasoning_micro_usd !== null && row.cost_reasoning_micro_usd !== undefined) {
      cost.reasoningCost = row.cost_reasoning_micro_usd;
    }
    
    return {
      contractVersion: row.contract_version,
      source: row.source,
      sourceEventId: row.source_event_id,
      providerName: row.provider_name,
      modelName: row.model_name,
      attemptKind: row.attempt_kind,
      attemptNumber: row.attempt_number,
      fallback: Boolean(row.fallback),
      routeReceipt: JSON.parse(row.route_receipt_json),
      requestId: row.request_id,
      runId: row.run_id ?? undefined,
      sessionId: row.session_id ?? undefined,
      turnId: row.turn_id ?? undefined,
      providerRequestId: row.provider_request_id ?? undefined,
      tokens,
      cost,
      startedAt: row.started_at,
      completedAt: row.completed_at ?? undefined,
      durationMs: row.duration_ms ?? undefined,
      status: row.status,
      error: row.error ?? undefined,
    };
  }

  public async getActivityInsights(): Promise<ActivityInsights> {
    await this.initialize();
    const db = await this.getDb();

    // Fast mode stats
    const fastModeRow = db.get<{ fast_count: number; total_count: number }>(`
      SELECT 
        COALESCE(SUM(CASE WHEN fast_mode = 1 THEN 1 ELSE 0 END), 0) AS fast_count,
        COUNT(*) AS total_count
      FROM zavorth_telemetry_ledger;
    `);

    const fastCount = fastModeRow?.fast_count || 0;
    const totalCount = fastModeRow?.total_count || 0;
    const fastModePercentage = totalCount > 0 ? Math.round((fastCount / totalCount) * 100) : 0;

    // Reasoning effort stats
    const reasoningRows = db.all<{ reasoning_effort: string; count: number }>(`
      SELECT reasoning_effort, COUNT(*) AS count
      FROM zavorth_telemetry_ledger
      WHERE reasoning_effort IS NOT NULL AND reasoning_effort != 'none'
      GROUP BY reasoning_effort
      ORDER BY count DESC;
    `);

    let predominantReasoning = 'none';
    let reasoningPercentage = 0;
    if (reasoningRows.length > 0) {
      predominantReasoning = reasoningRows[0].reasoning_effort;
      const reasoningTotal = reasoningRows.reduce((acc, curr) => acc + curr.count, 0);
      reasoningPercentage = reasoningTotal > 0 ? Math.round((reasoningRows[0].count / reasoningTotal) * 100) : 0;
    }

    // Sessions count
    const sessionCountRow = db.get<{ session_count: number }>(`
      SELECT COUNT(DISTINCT session_id) AS session_count
      FROM zavorth_telemetry_ledger;
    `);
    const totalSessions = sessionCountRow?.session_count || 0;

    // Skills / Tools explored & used
    const tools = await this.getTopTools(100);
    const skillsExplored = tools.length;
    const skillsActivelyUsed = tools.filter((t) => t.executions > 0).length;

    return {
      fastModeSessions: fastCount,
      fastModePercentage,
      predominantReasoningEffort: predominantReasoning,
      reasoningEffortPercentage: reasoningPercentage,
      skillsExplored,
      skillsActivelyUsed,
      totalSessions,
    };
  }

  public async getTopTools(limit: number = 5): Promise<ToolUsageStat[]> {
    await this.initialize();
    const db = await this.getDb();

    const rows = db.all<{ tools_invoked_json: string }>(`
      SELECT tools_invoked_json
      FROM zavorth_telemetry_ledger
      WHERE tools_invoked_json != '[]' AND tools_invoked_json IS NOT NULL;
    `);

    const counts = new Map<string, number>();

    for (const r of rows) {
      try {
        const parsed = JSON.parse(r.tools_invoked_json);
        if (Array.isArray(parsed)) {
          for (const item of parsed) {
            const toolName = typeof item === 'string' ? item : item?.name;
            if (toolName && typeof toolName === 'string') {
              counts.set(toolName, (counts.get(toolName) || 0) + 1);
            }
          }
        }
      } catch (error) { logger.debug('Non-fatal telemetry read: malformed ledger rows are skipped on purpose.', error); }
    }

    const sorted: ToolUsageStat[] = Array.from(counts.entries())
      .map(([tool, executions]) => ({
        tool,
        executions,
        category: this.resolveToolCategory(tool),
      }))
      .sort((a, b) => b.executions - a.executions);

    return sorted.slice(0, limit);
  }

  /**
 * Get aggregation from canonical provider events — ADR-010.
 * Used for budget checks and dashboards. Computed in SQL, no full loads.
 */
public async getCanonicalEventAggregation(query: CanonicalEventQuery = {}): Promise<CanonicalEventAggregation> {
    await this.initialize();
    const db = await this.getDb();
    
    const conditions: string[] = [];
    const params: unknown[] = [];
    
    if (query.since) {
      conditions.push('started_at >= ?');
      params.push(query.since);
    }
    if (query.until) {
      conditions.push('started_at <= ?');
      params.push(query.until);
    }
    if (query.providerName) {
      conditions.push('provider_name = ?');
      params.push(query.providerName);
    }
    if (query.modelName) {
      conditions.push('model_name = ?');
      params.push(query.modelName);
    }
    if (query.sessionId) {
      conditions.push('session_id = ?');
      params.push(query.sessionId);
    }
    if (query.runId) {
      conditions.push('run_id = ?');
      params.push(query.runId);
    }
    if (query.status) {
      conditions.push('status = ?');
      params.push(query.status);
    }
    if (query.attemptKind) {
      conditions.push('attempt_kind = ?');
      params.push(query.attemptKind);
    }
    
    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    
    // Total events
    const totalRow = db.get<{ count: number }>(
      `SELECT COUNT(*) AS count FROM zavorth_canonical_provider_events ${whereClause}`,
      params
    );
    const totalEvents = totalRow?.count ?? 0;
    
    // Total tokens by class
    const tokensRow = db.get<{
      input: number;
      output: number;
      cacheRead: number;
      cacheWrite: number;
      reasoning: number;
    }>(`
      SELECT 
        COALESCE(SUM(tokens_input_count), 0) AS input,
        COALESCE(SUM(tokens_output_count), 0) AS output,
        COALESCE(SUM(tokens_cache_read_count), 0) AS cacheRead,
        COALESCE(SUM(tokens_cache_write_count), 0) AS cacheWrite,
        COALESCE(SUM(tokens_reasoning_count), 0) AS reasoning
      FROM zavorth_canonical_provider_events ${whereClause}
    `, params);
    
    // Total cost
    const costRow = db.get<{ totalCostMicroUsd: number }>(`
      SELECT COALESCE(SUM(cost_total_micro_usd), 0) AS totalCostMicroUsd
      FROM zavorth_canonical_provider_events ${whereClause}
    `, params);
    const totalCostMicroUsd = costRow?.totalCostMicroUsd ?? 0;
    
    // By provider
    const providerRows = db.all<{ provider_name: string; events: number; tokens: number; costMicroUsd: number }>(`
      SELECT 
        provider_name,
        COUNT(*) AS events,
        COALESCE(SUM(tokens_input_count + tokens_output_count + COALESCE(tokens_cache_read_count, 0) + COALESCE(tokens_cache_write_count, 0) + COALESCE(tokens_reasoning_count, 0)), 0) AS tokens,
        COALESCE(SUM(cost_total_micro_usd), 0) AS costMicroUsd
      FROM zavorth_canonical_provider_events ${whereClause}
      GROUP BY provider_name
    `, params);
    
    const byProvider: Record<string, { events: number; tokens: number; costMicroUsd: number }> = {};
    for (const row of providerRows) {
      byProvider[row.provider_name] = {
        events: Number(row.events),
        tokens: Number(row.tokens),
        costMicroUsd: Number(row.costMicroUsd),
      };
    }
    
    // By model
    const modelRows = db.all<{ model_name: string; events: number; tokens: number; costMicroUsd: number }>(`
      SELECT 
        model_name,
        COUNT(*) AS events,
        COALESCE(SUM(tokens_input_count + tokens_output_count + COALESCE(tokens_cache_read_count, 0) + COALESCE(tokens_cache_write_count, 0) + COALESCE(tokens_reasoning_count, 0)), 0) AS tokens,
        COALESCE(SUM(cost_total_micro_usd), 0) AS costMicroUsd
      FROM zavorth_canonical_provider_events ${whereClause}
      GROUP BY model_name
    `, params);
    
    const byModel: Record<string, { events: number; tokens: number; costMicroUsd: number }> = {};
    for (const row of modelRows) {
      byModel[row.model_name ?? 'unknown'] = {
        events: Number(row.events),
        tokens: Number(row.tokens),
        costMicroUsd: Number(row.costMicroUsd),
      };
    }
    
    // By pricing state
    const pricingRows = db.all<{ pricing_state: string; events: number; costMicroUsd: number }>(`
      SELECT 
        pricing_state,
        COUNT(*) AS events,
        COALESCE(SUM(cost_total_micro_usd), 0) AS costMicroUsd
      FROM zavorth_canonical_provider_events ${whereClause}
      GROUP BY pricing_state
    `, params);
    
    const byPricingState: Record<string, { events: number; costMicroUsd: number }> = {};
    for (const row of pricingRows) {
      byPricingState[row.pricing_state] = {
        events: Number(row.events),
        costMicroUsd: Number(row.costMicroUsd),
      };
    }
    
    // Ensure all pricing states are present
    const allPricingStates: ('provider-reported' | 'estimated' | 'unpriced')[] = ['provider-reported', 'estimated', 'unpriced'];
    for (const state of allPricingStates) {
      if (!byPricingState[state]) {
        byPricingState[state] = { events: 0, costMicroUsd: 0 };
      }
    }
    
    return {
      totalEvents,
      totalTokens: {
        input: tokensRow?.input ?? 0,
        output: tokensRow?.output ?? 0,
        cacheRead: tokensRow?.cacheRead ?? 0,
        cacheWrite: tokensRow?.cacheWrite ?? 0,
        reasoning: tokensRow?.reasoning ?? 0,
      },
      totalCostMicroUsd,
      byProvider,
      byModel,
      byPricingState: byPricingState as Record<'provider-reported' | 'estimated' | 'unpriced', { events: number; costMicroUsd: number }>,
    };
  }

  public async getDashboardPayload(referenceDate: Date = new Date()): Promise<UsageActivityDashboardPayload> {
    const [metrics, heatmap, insights, topTools] = await Promise.all([
      this.getConsolidatedMetrics(),
      this.getHeatmapGrid(referenceDate),
      this.getActivityInsights(),
      this.getTopTools(5),
    ]);

    return {
      metrics,
      heatmap,
      insights,
      topTools,
      generatedAt: new Date().toISOString(),
    };
  }

  public resolveToolCategory(toolName: string): string {
    const definition = resolveDefaultAgentToolSecurityDefinition(toolName);
    const declared = resolveCategoryFromCapabilities(definition.capabilities);
    if (declared !== 'general_capability') return declared;

    // Fallback only for genuinely unknown names: deterministic bucket keyed
    // off a stable hash, so arbitrary future MCP/plugin tools stay visually
    // distinct without ever re-introducing name-based heuristics.
    const fallbackCategories = [
      'mcp_extension',
      'cli_execution',
      'filesystem_workspace',
      'version_control',
      'starmap_ledger',
      'research_web',
      'os_automation',
      'system_config',
    ];
    let hash = 0;
    for (let i = 0; i < toolName.length; i++) {
      hash = (hash * 31 + toolName.charCodeAt(i)) >>> 0;
    }
    return fallbackCategories[hash % fallbackCategories.length];
  }

  private calculateStreaks(sortedDateStrings: string[]): { currentStreakDays: number; maxStreakDays: number } {
    if (sortedDateStrings.length === 0) {
      return { currentStreakDays: 0, maxStreakDays: 0 };
    }

    const uniqueDates = Array.from(new Set(sortedDateStrings)).sort();
    let maxStreak = 1;
    let currentStreak = 0;
    let tempStreak = 1;

    for (let i = 1; i < uniqueDates.length; i++) {
      const prev = new Date(uniqueDates[i - 1]);
      const curr = new Date(uniqueDates[i]);
      const diffDays = Math.round((curr.getTime() - prev.getTime()) / (1000 * 60 * 60 * 24));

      if (diffDays === 1) {
        tempStreak++;
        if (tempStreak > maxStreak) {
          maxStreak = tempStreak;
        }
      } else {
        tempStreak = 1;
      }
    }

    // Check if the streak continues up to today or yesterday
    const todayStr = new Date().toISOString().slice(0, 10);
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayStr = yesterday.toISOString().slice(0, 10);

    const lastActiveDate = uniqueDates[uniqueDates.length - 1];
    if (lastActiveDate === todayStr || lastActiveDate === yesterdayStr) {
      let streakWalk = 1;
      for (let i = uniqueDates.length - 1; i > 0; i--) {
        const curr = new Date(uniqueDates[i]);
        const prev = new Date(uniqueDates[i - 1]);
        const diffDays = Math.round((curr.getTime() - prev.getTime()) / (1000 * 60 * 60 * 24));
        if (diffDays === 1) {
          streakWalk++;
        } else {
          break;
        }
      }
      currentStreak = streakWalk;
    } else {
      currentStreak = 0;
    }

    return {
      currentStreakDays: currentStreak,
      maxStreakDays: Math.max(maxStreak, currentStreak),
    };
  }

  private formatTokenCount(num: number): string {
    if (num >= 1000000) {
      return `${(num / 1000000).toFixed(1).replace('.', ',')} mi`;
    }
    if (num >= 1000) {
      return `${(num / 1000).toFixed(1).replace('.', ',')} mil`;
    }
    return String(num);
  }

  private formatDuration(seconds: number): string {
    if (seconds <= 0) return '0s';
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    if (mins > 0) {
      return `${mins}m ${secs}s`;
    }
    return `${secs}s`;
  }
}
