import fs from 'node:fs';
import path from 'node:path';
import { logger } from '../../../ai-gateway/shared/utils/logger.js';

export type ContextPressureTier = 'nominal' | 'moderate' | 'high' | 'critical';

export interface ContextPressureSnapshot {
  sessionId: string;
  modelId: string;
  maxContextTokens: number;
  currentEstimatedTokens: number;
  utilizationRatio: number;
  pressureTier: ContextPressureTier;
  cumulativeTurns: number;
  cumulativeInputTokens: number;
  cumulativeOutputTokens: number;
  compactionRecommended: boolean;
  timestamp: string;
}

export interface ContextPressureOptions {
  storageDir?: string;
  defaultMaxTokens?: number;
  now?: () => Date;
}

const DEFAULT_MAX_TOKENS = 128000;

export class ContextPressureTelemetryService {
  private readonly storagePath: string;
  private readonly defaultMaxTokens: number;
  private readonly now: () => Date;
  private readonly snapshots: Map<string, ContextPressureSnapshot> = new Map();

  constructor(options: ContextPressureOptions = {}) {
    const dir = options.storageDir || path.resolve(process.cwd(), '.zavorth', 'diagnostics');
    this.storagePath = path.join(dir, 'context-pressure.json');
    this.defaultMaxTokens = options.defaultMaxTokens || DEFAULT_MAX_TOKENS;
    this.now = options.now || (() => new Date());
    this.load();
  }

  public recordTurn(
    sessionId: string,
    inputTokens: number,
    outputTokens: number,
    options: { modelId?: string; maxTokens?: number } = {},
  ): ContextPressureSnapshot {
    const existing = this.snapshots.get(sessionId);
    const maxContextTokens = options.maxTokens || existing?.maxContextTokens || this.defaultMaxTokens;
    const modelId = options.modelId || existing?.modelId || 'default-model';
    const timestamp = this.now().toISOString();

    const cumulativeTurns = (existing?.cumulativeTurns || 0) + 1;
    const cumulativeInputTokens = (existing?.cumulativeInputTokens || 0) + Math.max(0, inputTokens);
    const cumulativeOutputTokens = (existing?.cumulativeOutputTokens || 0) + Math.max(0, outputTokens);

    // Current active context is the most recent prompt footprint + output
    const currentEstimatedTokens = Math.max(0, inputTokens + outputTokens);
    const utilizationRatio = Math.min(1.0, Math.round((currentEstimatedTokens / maxContextTokens) * 1000) / 1000);

    let pressureTier: ContextPressureTier = 'nominal';
    if (utilizationRatio >= 0.9) {
      pressureTier = 'critical';
    } else if (utilizationRatio >= 0.75) {
      pressureTier = 'high';
    } else if (utilizationRatio >= 0.5) {
      pressureTier = 'moderate';
    }

    const compactionRecommended = utilizationRatio >= 0.75;

    const snapshot: ContextPressureSnapshot = {
      sessionId,
      modelId,
      maxContextTokens,
      currentEstimatedTokens,
      utilizationRatio,
      pressureTier,
      cumulativeTurns,
      cumulativeInputTokens,
      cumulativeOutputTokens,
      compactionRecommended,
      timestamp,
    };

    this.snapshots.set(sessionId, snapshot);
    this.save();
    return snapshot;
  }

  public getSnapshot(sessionId: string): ContextPressureSnapshot | null {
    const snap = this.snapshots.get(sessionId);
    return snap ? { ...snap } : null;
  }

  public listSnapshots(): ContextPressureSnapshot[] {
    return Array.from(this.snapshots.values()).sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime(),
    );
  }

  public reset(sessionId: string): void {
    this.snapshots.delete(sessionId);
    this.save();
  }

  private load(): void {
    if (!fs.existsSync(this.storagePath)) {
      return;
    }

    try {
      const raw = fs.readFileSync(this.storagePath, 'utf8');
      const data = JSON.parse(raw) as ContextPressureSnapshot[];
      if (Array.isArray(data)) {
        for (const snap of data) {
          if (snap && snap.sessionId) {
            this.snapshots.set(snap.sessionId, snap);
          }
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      logger.warn(`[ContextPressureTelemetryService] Failed to load telemetry: ${msg}`);
    }
  }

  private save(): void {
    try {
      const targetDir = path.dirname(this.storagePath);
      fs.mkdirSync(targetDir, { recursive: true });
      const records = Array.from(this.snapshots.values());
      fs.writeFileSync(this.storagePath, `${JSON.stringify(records, null, 2)}\n`, 'utf8');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      logger.warn(`[ContextPressureTelemetryService] Failed to persist telemetry: ${msg}`);
    }
  }
}
