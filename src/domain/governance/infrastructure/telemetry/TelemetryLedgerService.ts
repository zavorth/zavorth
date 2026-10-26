import { Database } from '../../../../shared/infrastructure/storage/Database.js';
import type { Database as SQLiteDatabase } from 'better-sqlite3';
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
import { resolveCategoryFromCapabilities } from './ToolCategoryResolver.js';
import { resolveDefaultAgentToolSecurityDefinition } from '../../../security/AgentToolSecurityCatalog.js';
import { logger } from '../../../../logger.js';

interface TelemetryDbClient {
  run(sql: string, params?: unknown[]): void;
  get<T = Record<string, unknown>>(sql: string, params?: unknown[]): T | undefined;
  all<T = Record<string, unknown>>(sql: string, params?: unknown[]): T[];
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
      } catch {
        // Non-fatal telemetry read: malformed ledger rows are skipped on purpose.
      }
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
