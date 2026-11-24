/**
 * Mid-session model route + per-model usage ledger.
 * Extends the intent of LLMModelSwitcherService for durable session overrides.
 * 
 * Usage data now comes from ADR-010 canonical provider events (source of truth).
 * Route override data remains in local JSON for session-scoped model pinning.
 */

import fs from 'node:fs';
import path from 'node:path';
import { TelemetryLedgerService } from '../../governance/infrastructure/telemetry/TelemetryLedgerService.js';
import type { CanonicalProviderEvent } from '../../../../contracts/runtime/model/index.js';
import type { Database as SQLiteDatabase } from 'better-sqlite3';

export type SessionModelRoute = {
  sessionId: string;
  providerName: string | null;
  modelName: string;
  setAt: string;
  source: 'user' | 'cli' | 'slash' | 'system';
};

export type SessionModelUsageEntry = {
  at: string;
  providerName: string | null;
  modelName: string;
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
  note: string | null;
};

export type SessionModelLedger = {
  sessionId: string;
  route: SessionModelRoute | null;
  usage: SessionModelUsageEntry[];
  totalsByModel: Record<string, {
    calls: number;
    inputTokens: number;
    outputTokens: number;
    estimatedCostUsd: number;
  }>;
  updatedAt: string;
};

type Runtime = {
  storageDir?: string;
  now?: () => Date;
  rawDb?: SQLiteDatabase;
};

export class SessionModelRouteService {
  private static instance: SessionModelRouteService | null = null;
  private readonly storageDir: string;
  private readonly now: () => Date;
  private readonly canonicalLedger: TelemetryLedgerService;

  public constructor(runtime: Runtime = {}) {
    this.storageDir = runtime.storageDir
      || path.join(process.cwd(), 'data', 'runtime', 'session-model-routes');
    this.now = runtime.now || (() => new Date());
    this.canonicalLedger = new TelemetryLedgerService({ rawDb: runtime.rawDb });
    if (!fs.existsSync(this.storageDir)) {
      fs.mkdirSync(this.storageDir, { recursive: true });
    }
  }

  public static getInstance(): SessionModelRouteService {
    if (!SessionModelRouteService.instance) {
      SessionModelRouteService.instance = new SessionModelRouteService();
    }
    return SessionModelRouteService.instance;
  }

  public setSessionModel(input: {
    sessionId: string;
    modelName: string;
    providerName?: string | null;
    source?: SessionModelRoute['source'];
  }): SessionModelLedger {
    const sessionId = normalizeId(input.sessionId);
    const modelName = String(input.modelName || '').trim();
    if (!sessionId || !modelName) {
      throw new Error('sessionId and modelName are required');
    }
    const ledger = this.readLedger(sessionId);
    ledger.route = {
      sessionId,
      modelName,
      providerName: clean(input.providerName),
      setAt: this.now().toISOString(),
      source: input.source || 'user',
    };
    ledger.updatedAt = this.now().toISOString();
    this.writeLedger(ledger);
    return ledger;
  }

  public clearSessionModel(sessionId: string): SessionModelLedger {
    const ledger = this.readLedger(normalizeId(sessionId));
    ledger.route = null;
    ledger.updatedAt = this.now().toISOString();
    this.writeLedger(ledger);
    return ledger;
  }

  public getSessionModel(sessionId: string): SessionModelRoute | null {
    return this.readLedger(normalizeId(sessionId)).route;
  }

  /**
   * @deprecated Usage is now recorded via ADR-010 canonical provider events.
   * This method is kept for backward compatibility during cutover.
   * It writes to the local JSON ledger but does NOT create canonical events.
   */
  public recordUsage(input: {
    sessionId: string;
    modelName: string;
    providerName?: string | null;
    inputTokens?: number;
    outputTokens?: number;
    estimatedCostUsd?: number;
    note?: string | null;
  }): SessionModelLedger {
    const sessionId = normalizeId(input.sessionId);
    const modelName = String(input.modelName || '').trim() || 'unknown';
    const ledger = this.readLedger(sessionId);
    const entry: SessionModelUsageEntry = {
      at: this.now().toISOString(),
      modelName,
      providerName: clean(input.providerName),
      inputTokens: Math.max(0, Number(input.inputTokens || 0) || 0),
      outputTokens: Math.max(0, Number(input.outputTokens || 0) || 0),
      estimatedCostUsd: Math.max(0, Number(input.estimatedCostUsd || 0) || 0),
      note: clean(input.note),
    };
    ledger.usage.push(entry);
    if (ledger.usage.length > 500) {
      ledger.usage = ledger.usage.slice(-500);
    }
    const key = `${entry.providerName || 'any'}/${entry.modelName}`;
    const totals = ledger.totalsByModel[key] || {
      calls: 0,
      inputTokens: 0,
      outputTokens: 0,
      estimatedCostUsd: 0,
    };
    totals.calls += 1;
    totals.inputTokens += entry.inputTokens;
    totals.outputTokens += entry.outputTokens;
    totals.estimatedCostUsd += entry.estimatedCostUsd;
    ledger.totalsByModel[key] = totals;
    ledger.updatedAt = this.now().toISOString();
    this.writeLedger(ledger);
    return ledger;
  }

  /**
   * Get the session ledger with usage projected from canonical provider events.
   * This replaces the local JSON usage data with authoritative canonical data.
   */
  public async getLedger(sessionId: string): Promise<SessionModelLedger> {
    const localLedger = this.readLedger(normalizeId(sessionId));
    
    // Fetch canonical events for this session
    const canonicalEvents = await this.canonicalLedger.getCanonicalEventsBySession(sessionId);
    
    // Project canonical events into usage entries
    const usage: SessionModelUsageEntry[] = canonicalEvents
      .filter((e) => e.status === 'succeeded') // Only completed successful attempts
      .map((event) => ({
        at: event.completedAt || event.startedAt,
        providerName: event.providerName,
        modelName: event.modelName || 'unknown',
        inputTokens: event.tokens.input.count,
        outputTokens: event.tokens.output.count,
        estimatedCostUsd: event.cost.totalMicroUsd / 1_000_000,
        note: `canonical:${event.attemptKind}`,
      }));
    
    // Compute totals from canonical events
    const totalsByModel: Record<string, { calls: number; inputTokens: number; outputTokens: number; estimatedCostUsd: number }> = {};
    for (const event of canonicalEvents) {
      if (event.status !== 'succeeded') continue;
      const key = `${event.providerName}/${event.modelName || 'unknown'}`;
      const totals = totalsByModel[key] || {
        calls: 0,
        inputTokens: 0,
        outputTokens: 0,
        estimatedCostUsd: 0,
      };
      totals.calls += 1;
      totals.inputTokens += event.tokens.input.count;
      totals.outputTokens += event.tokens.output.count;
      totals.estimatedCostUsd += event.cost.totalMicroUsd / 1_000_000;
      totalsByModel[key] = totals;
    }
    
    // Merge local usage with canonical usage (canonical takes precedence for overlapping keys)
    const mergedUsage = [...usage];
    for (const localEntry of localLedger.usage) {
      const localKey = `${localEntry.providerName || 'any'}/${localEntry.modelName}`;
      const hasCanonical = canonicalEvents.some(
        (e) => e.status === 'succeeded' && 
        `${e.providerName}/${e.modelName || 'unknown'}` === localKey
      );
      if (!hasCanonical) {
        mergedUsage.push(localEntry);
      }
    }
    
    // Merge totalsByModel (canonical takes precedence)
    const mergedTotalsByModel = { ...totalsByModel };
    for (const [key, localTotals] of Object.entries(localLedger.totalsByModel)) {
      if (!(key in mergedTotalsByModel)) {
        mergedTotalsByModel[key] = localTotals;
      }
    }
    
    return {
      ...localLedger,
      usage: mergedUsage,
      totalsByModel: mergedTotalsByModel,
      updatedAt: this.now().toISOString(),
    };
  }

  private readLedger(sessionId: string): SessionModelLedger {
    const id = normalizeId(sessionId) || 'default';
    const filePath = this.ledgerPath(id);
    if (!fs.existsSync(filePath)) {
      return {
        sessionId: id,
        route: null,
        usage: [],
        totalsByModel: {},
        updatedAt: this.now().toISOString(),
      };
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as SessionModelLedger;
      return {
        sessionId: id,
        route: parsed.route || null,
        usage: Array.isArray(parsed.usage) ? parsed.usage : [],
        totalsByModel: parsed.totalsByModel && typeof parsed.totalsByModel === 'object'
          ? parsed.totalsByModel
          : {},
        updatedAt: parsed.updatedAt || this.now().toISOString(),
      };
    } catch {
      return {
        sessionId: id,
        route: null,
        usage: [],
        totalsByModel: {},
        updatedAt: this.now().toISOString(),
      };
    }
  }

  private writeLedger(ledger: SessionModelLedger): void {
    const filePath = this.ledgerPath(ledger.sessionId);
    fs.writeFileSync(filePath, JSON.stringify(ledger, null, 2), 'utf8');
  }

  private ledgerPath(sessionId: string): string {
    const safe = sessionId.replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 120) || 'default';
    return path.join(this.storageDir, `${safe}.json`);
  }
}

function normalizeId(value: unknown): string {
  return String(value || '').trim();
}

function clean(value: unknown): string | null {
  const text = String(value ?? '').trim();
  return text || null;
}
