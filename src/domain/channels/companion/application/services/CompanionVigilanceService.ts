import { logger } from '../../../../../ai-gateway/shared/utils/logger.js';
import {
  buildVigilanceSystemPrompt,
  COMPANION_DECISION_SCHEMA,
  COMPANION_EVENT_CYCLE,
  VIGILANCE_SIGNAL_SCHEMA,
  VigilanceCycleError,
  type CompanionApprovalReceipt,
  type CompanionEventBusPort,
  type CompanionLlmMessage,
  type CompanionVigilanceCycleResult,
  type CompanionVigilanceInsight,
  type ICompanionApprovalPort,
  type ICompanionLlmPort,
  type IVigilanceSource,
  type VigilanceSignal,
} from '../../contracts/CompanionVigilanceContracts.js';

export interface CompanionVigilanceServiceOptions {
  readonly sources?: readonly IVigilanceSource[];
  readonly llm?: ICompanionLlmPort | null;
  readonly approval?: ICompanionApprovalPort | null;
  readonly eventBus?: CompanionEventBusPort | null;
  /** Minimum wall time between real cycles. Tick listeners may fire more often; this self-throttles. */
  readonly minCycleIntervalMs?: number;
  readonly maxInsightsPerCycle?: number;
  readonly idFactory?: () => string;
  readonly now?: () => Date;
  /** Diagnostic sink. The shared logger is the default; tests may capture. */
  readonly warn?: (message: string, context?: unknown) => void;
}

export interface CompanionVigilanceCycleSummary {
  readonly cyclesRun: number;
  readonly lastCycleAt: string | null;
  readonly lastStatus: 'ok' | 'failed' | null;
  readonly registeredSourceIds: readonly string[];
}

const DEFAULT_MIN_CYCLE_INTERVAL_MS = 15 * 60 * 1000;
const DEFAULT_MAX_INSIGHTS = 5;

const RAW_LOG_SAMPLE_CHARS = 240;
const FIRST_FAILURE_RAW_LOG_SAMPLE_CHARS = 2000;
let firstInvalidPayloadLogged = false;

interface DecisionPayloadIssue {
  readonly message: string;
  readonly path: readonly PropertyKey[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Single-line, control-char-free, length-bounded sample of a raw LLM response for log messages. */
function toLogSample(content: string | null, maxChars: number): string {
  if (!content) {
    return '';
  }
  const cleaned = content.replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
  return cleaned.length > maxChars ? `${cleaned.slice(0, maxChars)}…` : cleaned;
}

// The only two envelope drifts accepted before validation: a bare top-level
// array of insights, and the same object nested under a "result" wrapper.
// Everything else is validated as-is and fails loudly. "decision" is only
// case-normalized (the prompt asks for lowercase; models drift), never repaired.
function normalizeDecisionEnvelope(parsed: unknown): unknown {
  let candidate = parsed;
  if (isRecord(candidate) && isRecord(candidate.result) && !('insights' in candidate)) {
    candidate = candidate.result;
  }
  if (Array.isArray(candidate)) {
    candidate = { insights: candidate };
  }
  if (isRecord(candidate) && Array.isArray(candidate.insights)) {
    const insights: readonly unknown[] = candidate.insights;
    candidate = {
      ...candidate,
      insights: insights.map((insight) =>
        isRecord(insight) && typeof insight.decision === 'string'
          ? { ...insight, decision: insight.decision.trim().toLowerCase() }
          : insight,
      ),
    };
  }
  return candidate;
}

/**
 * Companion vigilance plane (F0).
 *
 * Collects structured signals from registered sources, asks the LLM what
 * requires human attention, and lands every outcome in exactly one of two
 * fail-closed buckets: an unapproved pending decision ("ask") or an
 * informational note for the daily brief ("tell").
 *
 * The service never executes anything on its own and never touches a
 * concrete provider, store, or channel — all of those arrive as ports.
 */
export class CompanionVigilanceService {
  private readonly sources = new Map<string, IVigilanceSource>();
  private readonly llm: ICompanionLlmPort | null;
  private readonly approval: ICompanionApprovalPort | null;
  private readonly eventBus: CompanionEventBusPort | null;
  private readonly minCycleIntervalMs: number;
  private readonly maxInsightsPerCycle: number;
  private readonly idFactory: () => string;
  private readonly now: () => Date;
  private readonly warn: (message: string, context?: unknown) => void;

  private lastCycleAtMs: number | null = null;
  private cyclesRun = 0;
  private lastSummary: CompanionVigilanceCycleSummary | null = null;
  private inFlight = false;

  public constructor(options: CompanionVigilanceServiceOptions = {}) {
    for (const source of options.sources ?? []) {
      this.sources.set(source.sourceId, source);
    }
    this.llm = options.llm ?? null;
    this.approval = options.approval ?? null;
    this.eventBus = options.eventBus ?? null;
    this.minCycleIntervalMs = options.minCycleIntervalMs ?? DEFAULT_MIN_CYCLE_INTERVAL_MS;
    this.maxInsightsPerCycle = options.maxInsightsPerCycle ?? DEFAULT_MAX_INSIGHTS;
    this.idFactory = options.idFactory ?? (() => `vigilance-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`);
    this.now = options.now ?? (() => new Date());
    this.warn = options.warn ?? ((message, context) => {
      if (context === undefined) {
        logger.warn(message);
        return;
      }
      logger.warn(message, context as Record<string, unknown>);
    });
  }

  public registerSource(source: IVigilanceSource): void {
    this.sources.set(source.sourceId, source);
  }

  public listSourceIds(): readonly string[] {
    return Array.from(this.sources.keys());
  }

  public getLastCycleSummary(): CompanionVigilanceCycleSummary | null {
    return this.lastSummary;
  }

  public getHealthSummary(): CompanionVigilanceCycleSummary {
    return this.lastSummary ?? {
      cyclesRun: this.cyclesRun,
      lastCycleAt: null,
      lastStatus: null,
      registeredSourceIds: this.listSourceIds(),
    };
  }

  /**
   * Runs one vigilance cycle. Safe to call from a scheduler tick listener:
   * it self-throttles and never throws for expected conditions (empty state,
   * invalid payload). Infrastructure failures (LLM unavailable) throw a typed
   * VigilanceCycleError so the caller can log and reschedule.
   */
  public async runVigilanceCycle(): Promise<CompanionVigilanceCycleResult> {
    const startedAt = this.now();
    const cycleId = this.idFactory();

    if (this.inFlight) {
      return this.skippedResult(cycleId, startedAt, 'throttled', [], 0);
    }
    this.inFlight = true;
    try {
      return await this.runCycleInner(cycleId, startedAt);
    } finally {
      this.inFlight = false;
    }
  }

  private async runCycleInner(cycleId: string, startedAt: Date): Promise<CompanionVigilanceCycleResult> {
    if (this.lastCycleAtMs !== null) {
      const elapsed = startedAt.getTime() - this.lastCycleAtMs;
      if (elapsed < this.minCycleIntervalMs) {
        return this.skippedResult(cycleId, startedAt, 'throttled', [], 0);
      }
    }

    if (this.sources.size === 0) {
      return this.skippedResult(cycleId, startedAt, 'no_sources', [], 0);
    }

    const { signals, warnings } = await this.collectSignals();

    if (signals.length === 0) {
      return this.skippedResult(cycleId, startedAt, 'no_signals', warnings, this.sources.size);
    }

    if (!this.llm) {
      throw new VigilanceCycleError('LLM_UNAVAILABLE', 'No LLM port is configured for the companion vigilance plane.');
    }

    const messages: CompanionLlmMessage[] = [
      { role: 'system', content: buildVigilanceSystemPrompt(this.maxInsightsPerCycle) },
      { role: 'user', content: JSON.stringify({ signals }) },
    ];

    let rawContent: string | null;
    try {
      const response = await this.llm.chat(messages);
      rawContent = response.content;
    } catch (err: unknown) {
      throw new VigilanceCycleError(
        'LLM_UNAVAILABLE',
        err instanceof Error ? err.message : String(err),
        { cause: err },
      );
    }

    const payload = this.parseDecisionPayload(rawContent);
    if (!payload.success) {
      this.warnInvalidPayload(cycleId, (payload as { success: false; error: { issues: DecisionPayloadIssue[] } }).error.issues, rawContent);
      return this.skippedResult(cycleId, startedAt, 'invalid_payload', warnings, this.sources.size, signals.length);
    }

    const insights = await this.materializeInsights(cycleId, payload.data.insights.slice(0, this.maxInsightsPerCycle), warnings);

    const durationMs = this.now().getTime() - startedAt.getTime();
    const asked = insights.filter((insight) => insight.decision === 'ask').length;
    const told = insights.filter((insight) => insight.decision === 'tell').length;

    const result: CompanionVigilanceCycleResult = {
      cycleId,
      startedAt: startedAt.toISOString(),
      durationMs,
      signalsCollected: signals.length,
      sourcesPolled: this.sources.size,
      insights,
      asked,
      told,
      ok: true,
      skipped: null,
      warnings,
    };

    this.recordCycle(result);
    await this.publishCycle(result);

    return result;
  }

  /** The gateway log keeps the message but drops the context object, so every failure detail must live in the message string. */
  private warnInvalidPayload(cycleId: string, issues: readonly DecisionPayloadIssue[], rawContent: string | null): void {
    const details = issues
      .slice(0, 3)
      .map((issue) => (issue.path.length > 0 ? `${issue.path.join('.')}: ${issue.message}` : issue.message))
      .join('; ');
    const message = `[CompanionVigilance] LLM returned an invalid decision payload (cycleId=${cycleId}): ${details} | raw="${toLogSample(rawContent, RAW_LOG_SAMPLE_CHARS)}"`;
    if (firstInvalidPayloadLogged) {
      this.warn(message);
      return;
    }
    // One-time per process: the first failure also carries a longer raw sample for diagnosis.
    firstInvalidPayloadLogged = true;
    this.warn(`${message} | firstFailureRaw="${toLogSample(rawContent, FIRST_FAILURE_RAW_LOG_SAMPLE_CHARS)}"`);
  }

  private async collectSignals(): Promise<{ signals: VigilanceSignal[]; warnings: string[] }> {
    const warnings: string[] = [];
    const collected = await Promise.allSettled(
      Array.from(this.sources.values()).map(async (source) => ({
        source,
        signals: await source.collect(),
      })),
    );

    const signals: VigilanceSignal[] = [];
    for (const entry of collected) {
      if (entry.status === 'rejected') {
        const message = entry.reason instanceof Error ? entry.reason.message : String(entry.reason);
        warnings.push(`source_failed: ${message}`);
        this.warn('[CompanionVigilance] Vigilance source failed to collect', { error: message });
        continue;
      }
      for (const signal of entry.value.signals) {
        const parsed = VIGILANCE_SIGNAL_SCHEMA.safeParse(signal);
        if (!parsed.success) {
          const issue = parsed.error.issues[0]?.message ?? 'invalid signal';
          warnings.push(`invalid_signal_from_${entry.value.source.sourceId}: ${issue}`);
          this.warn('[CompanionVigilance] Dropped invalid vigilance signal', {
            sourceId: entry.value.source.sourceId,
            issue,
          });
          continue;
        }
        signals.push(parsed.data);
      }
    }
    return { signals, warnings };
  }

  private parseDecisionPayload(content: string | null): { success: true; data: { insights: Array<{ decision: 'ask' | 'tell'; title: string; reason: string; suggestedTool?: string; suggestedArgs?: Record<string, unknown>; sourceId?: string }> } } | { success: false; error: { issues: DecisionPayloadIssue[] } } {
    if (!content || !content.trim()) {
      return { success: false, error: { issues: [{ message: 'empty LLM response', path: [] }] } };
    }
    const objectStart = content.indexOf('{');
    const arrayStart = content.indexOf('[');
    const startsArray = arrayStart !== -1 && (objectStart === -1 || arrayStart < objectStart);
    const jsonStart = startsArray ? arrayStart : objectStart;
    const jsonEnd = content.lastIndexOf(startsArray ? ']' : '}');
    if (jsonStart === -1 || jsonEnd <= jsonStart) {
      return { success: false, error: { issues: [{ message: 'no JSON object found in LLM response', path: [] }] } };
    }
    try {
      const parsedUnknown: unknown = JSON.parse(content.slice(jsonStart, jsonEnd + 1));
      return COMPANION_DECISION_SCHEMA.safeParse(normalizeDecisionEnvelope(parsedUnknown));
    } catch (err: unknown) {
      return { success: false, error: { issues: [{ message: err instanceof Error ? err.message : String(err), path: [] }] } };
    }
  }

  private async materializeInsights(
    cycleId: string,
    candidates: Array<{ decision: 'ask' | 'tell'; title: string; reason: string; suggestedTool?: string; suggestedArgs?: Record<string, unknown>; sourceId?: string }>,
    warnings: string[],
  ): Promise<CompanionVigilanceInsight[]> {
    const insights: CompanionVigilanceInsight[] = [];
    for (const candidate of candidates) {
      if (candidate.decision === 'ask') {
        if (!this.approval) {
          warnings.push(`ask_downgraded_to_tell: no approval port configured for "${candidate.title}"`);
          this.warn('[CompanionVigilance] "ask" insight downgraded to "tell": no approval port configured.', {
            cycleId,
            title: candidate.title,
          });
          insights.push({
            decision: 'tell',
            title: candidate.title,
            reason: candidate.reason,
            suggestedTool: candidate.suggestedTool ?? null,
            suggestedArgs: candidate.suggestedArgs ?? null,
            sourceId: candidate.sourceId ?? null,
            permissionId: null,
          });
          await this.emitInsight('tell', cycleId, candidate.title, candidate.reason, candidate.sourceId ?? null, null);
          continue;
        }
        const receipt: CompanionApprovalReceipt = await this.requestApprovalOrThrow(candidate);
        insights.push({
          decision: 'ask',
          title: candidate.title,
          reason: candidate.reason,
          suggestedTool: candidate.suggestedTool ?? null,
          suggestedArgs: candidate.suggestedArgs ?? null,
          sourceId: candidate.sourceId ?? null,
          permissionId: receipt.permissionId,
        });
        await this.emitInsight('ask', cycleId, candidate.title, candidate.reason, candidate.sourceId ?? null, receipt.permissionId);
        continue;
      }
      insights.push({
        decision: 'tell',
        title: candidate.title,
        reason: candidate.reason,
        suggestedTool: candidate.suggestedTool ?? null,
        suggestedArgs: candidate.suggestedArgs ?? null,
        sourceId: candidate.sourceId ?? null,
        permissionId: null,
      });
      await this.emitInsight('tell', cycleId, candidate.title, candidate.reason, candidate.sourceId ?? null, null);
    }
    return insights;
  }

  private async requestApprovalOrThrow(
    candidate: { title: string; reason: string; suggestedTool?: string; suggestedArgs?: Record<string, unknown> },
  ): Promise<CompanionApprovalReceipt> {
    if (!this.approval) {
      throw new VigilanceCycleError('APPROVAL_UNAVAILABLE', 'No approval port is configured for the companion vigilance plane.');
    }
    try {
      return await this.approval.requestApproval({
        prompt: `[Companion] ${candidate.title}: ${candidate.reason}`,
        toolName: candidate.suggestedTool ?? null,
        args: candidate.suggestedArgs ?? {},
        category: 'INTERNAL',
        sessionId: 'companion',
        requestedBy: 'companion-vigilance',
        reason: candidate.reason,
      });
    } catch (err: unknown) {
      throw new VigilanceCycleError(
        'APPROVAL_UNAVAILABLE',
        err instanceof Error ? err.message : String(err),
        { cause: err },
      );
    }
  }

  private async emitInsight(
    kind: 'ask' | 'tell',
    cycleId: string,
    title: string,
    reason: string,
    sourceId: string | null,
    permissionId: string | null,
  ): Promise<void> {
    if (!this.eventBus) {
      return;
    }
    try {
      await this.eventBus.emit(COMPANION_EVENT_CYCLE, {
        kind,
        cycleId,
        title,
        reason,
        sourceId,
        permissionId,
      });
    } catch (err: unknown) {
      this.warn('[CompanionVigilance] Failed to emit insight event', {
        cycleId,
        kind,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  private async publishCycle(result: CompanionVigilanceCycleResult): Promise<void> {
    if (!this.eventBus) {
      return;
    }
    try {
      await this.eventBus.emit(COMPANION_EVENT_CYCLE, {
        kind: 'cycle',
        cycleId: result.cycleId,
        asked: result.asked,
        told: result.told,
        signalsCollected: result.signalsCollected,
        durationMs: result.durationMs,
      });
    } catch (err: unknown) {
      this.warn('[CompanionVigilance] Failed to publish cycle event', {
        cycleId: result.cycleId,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  private skippedResult(
    cycleId: string,
    startedAt: Date,
    reason: 'no_sources' | 'no_signals' | 'throttled' | 'invalid_payload',
    warnings: string[],
    sourcesPolled: number,
    signalsCollected = 0,
  ): CompanionVigilanceCycleResult {
    const durationMs = this.now().getTime() - startedAt.getTime();
    const result: CompanionVigilanceCycleResult = {
      cycleId,
      startedAt: startedAt.toISOString(),
      durationMs,
      signalsCollected,
      sourcesPolled,
      insights: [],
      asked: 0,
      told: 0,
      ok: reason !== 'invalid_payload',
      skipped: reason,
      warnings,
    };
    if (reason !== 'throttled') {
      this.recordCycle(result);
      void this.publishCycle(result);
    }
    return result;
  }

  private recordCycle(result: CompanionVigilanceCycleResult): void {
    this.cyclesRun += 1;
    this.lastCycleAtMs = this.now().getTime();
    this.lastSummary = {
      cyclesRun: this.cyclesRun,
      lastCycleAt: result.startedAt,
      lastStatus: result.ok ? 'ok' : 'failed',
      registeredSourceIds: this.listSourceIds(),
    };
  }
}
