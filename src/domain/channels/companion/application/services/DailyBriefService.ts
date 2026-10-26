import { logger } from '../../../../../ai-gateway/shared/utils/logger.js';
import type { CompanionEventBusPort, ICompanionLlmPort } from '../../contracts/CompanionVigilanceContracts.js';
import {
  BRIEF_FACT_SCHEMA,
  BRIEF_MONITORED_EVENT_PATTERNS,
  COMPANION_BRIEF_EVENT,
  type BriefFact,
  type CompanionBriefResult,
  type CompanionBusListenerPort,
  type ICompanionBriefDeliveryPort,
} from '../../contracts/CompanionBriefContracts.js';

export interface DailyBriefServiceOptions {
  readonly busListener: CompanionBusListenerPort;
  readonly llm?: ICompanionLlmPort | null;
  readonly eventBus?: CompanionEventBusPort | null;
  readonly delivery?: ICompanionBriefDeliveryPort | null;
  readonly maxFactsPerBrief?: number;
  readonly minBriefIntervalMs?: number;
  readonly targetChannel?: string;
  readonly idFactory?: () => string;
  readonly now?: () => Date;
}

/**
 * Companion daily brief service (F2, bus-listener revision).
 *
 * Subscribes to the canonical AgentRunRuntimeEventBus and accumulates
 * events that match importance patterns. At brief time, the accumulated
 * events ARE the facts — no per-source adapters, no manual wiring.
 *
 * Any Zavorth system that emits events on the bus is automatically
 * visible. New capabilities that emit new event types are automatically
 * included. The Companion sees everything because everything already
 * flows through the bus.
 */
export class DailyBriefService {
  private readonly busListener: CompanionBusListenerPort;
  private readonly llm: ICompanionLlmPort | null;
  private readonly eventBus: CompanionEventBusPort | null;
  private readonly delivery: ICompanionBriefDeliveryPort | null;
  private readonly maxFactsPerBrief: number;
  private readonly minBriefIntervalMs: number;
  private readonly idFactory: () => string;
  private readonly now: () => Date;
  private readonly targetChannel: string;

  private readonly accumulatedFacts: BriefFact[] = [];
  private unsubscribe: (() => void) | null = null;
  private lastBriefAtMs: number | null = null;

  public constructor(options: DailyBriefServiceOptions) {
    this.busListener = options.busListener;
    this.llm = options.llm ?? null;
    this.eventBus = options.eventBus ?? null;
    this.delivery = options.delivery ?? null;
    this.maxFactsPerBrief = options.maxFactsPerBrief ?? 50;
    this.minBriefIntervalMs = options.minBriefIntervalMs ?? 20 * 60 * 60 * 1000;
    this.targetChannel = options.targetChannel ?? 'telegram';
    this.idFactory = options.idFactory ?? (() => `brief-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`);
    this.now = options.now ?? (() => new Date());
  }

  /**
   * Subscribes to the bus. From this moment, every matching event is
   * accumulated as a fact. Call once at boot; call stop() at shutdown.
   */
  public start(): void {
    if (this.unsubscribe) return;
    try {
      this.unsubscribe = this.busListener.onEvent((type, payload) => {
        this.accumulateEvent(type, payload);
      });
      logger.info('[DailyBrief] Bus listener started. Accumulating events matching monitored patterns.');
    } catch (error: unknown) {
      logger.warn('[DailyBrief] Bus does not support subscriptions; brief will run on schedule without event accumulation.', {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  public stop(): void {
    if (this.unsubscribe) {
      this.unsubscribe();
      this.unsubscribe = null;
      logger.info('[DailyBrief] Bus listener stopped.');
    }
  }

  private accumulateEvent(type: string, payload: Record<string, unknown>): void {
    if (!BRIEF_MONITORED_EVENT_PATTERNS.some((p) => type === p || type.startsWith(p))) return;

    const fact: BriefFact = {
      id: `${type}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      sourceId: String(payload.sourceId ?? payload.source ?? 'event-bus'),
      eventType: type,
      title: String(payload.title ?? payload.message ?? type),
      detail: typeof payload.detail === 'string' ? payload.detail : undefined,
      importance: this.resolveImportance(type, payload),
      timestamp: new Date().toISOString(),
    };

    const parsed = BRIEF_FACT_SCHEMA.safeParse(fact);
    if (!parsed.success) {
      logger.warn('[DailyBrief] Dropped invalid accumulated fact', {
        eventType: type,
        issue: parsed.error.issues[0]?.message ?? 'validation failed',
      });
      return;
    }

    this.accumulatedFacts.push(parsed.data);
    if (this.accumulatedFacts.length > this.maxFactsPerBrief * 3) {
      this.accumulatedFacts.shift();
    }
  }

  private resolveImportance(type: string, payload: Record<string, unknown>): 'critical' | 'high' | 'medium' | 'low' {
    if (type.includes('error') || type.includes('failed')) return 'critical';
    if (type.includes('budget') || type.includes('stall')) return 'high';
    if (payload.importance === 'critical' || payload.importance === 'high') return payload.importance as 'critical' | 'high';
    return 'medium';
  }

  public async runDailyBrief(): Promise<CompanionBriefResult> {
    const briefId = this.idFactory();
    const generatedAt = this.now().toISOString();
    const warnings: string[] = [];

    if (this.lastBriefAtMs !== null) {
      const elapsed = this.now().getTime() - this.lastBriefAtMs;
      if (elapsed < this.minBriefIntervalMs) {
        logger.info('[DailyBrief] Throttled: last brief was less than the configured interval ago.', { briefId });
        return this.buildResult(briefId, generatedAt, [], 'Brief throttled.', false, [`throttled: ${elapsed}ms since last brief`], []);
      }
    }
    this.lastBriefAtMs = this.now().getTime();

    const facts = this.accumulatedFacts.slice(0, this.maxFactsPerBrief);

    if (facts.length === 0) {
      logger.info('[DailyBrief] No events accumulated for the brief.', { briefId });
      const result = this.buildResult(briefId, generatedAt, [], 'No significant events since the last brief.', false, [], []);
      await this.publish(result);
      return result;
    }

    const redactedText = await this.redactWithLlm(facts, warnings);
    const result = this.buildResult(briefId, generatedAt, facts, redactedText, redactedText !== this.renderFactualList(facts), warnings, []);

    if (this.delivery) {
      try {
        const deliveryResult = await this.delivery.deliver(result, this.targetChannel);
        if (deliveryResult.delivered) {
          (result.deliveryTargets as string[]).push(deliveryResult.channel);
        }
      } catch (err: unknown) {
        warnings.push(`delivery_failed: ${err instanceof Error ? err.message : String(err)}`);
        logger.warn('[DailyBrief] Brief delivery failed', { briefId, error: err instanceof Error ? err.message : String(err) });
      }
    }

    await this.publish(result);

    this.accumulatedFacts.length = 0;

    return result;
  }

  private async redactWithLlm(facts: BriefFact[], warnings: string[]): Promise<string> {
    if (!this.llm) {
      warnings.push('llm_unavailable: factual list only');
      return this.renderFactualList(facts);
    }

    const factLines = facts.map((f, i) =>
      `${i + 1}. [${f.eventType}] ${f.title}${f.detail ? ` — ${f.detail}` : ''} (importance: ${f.importance})`,
    );

    const messages = [
      {
        role: 'system' as const,
        content: [
          'You are the Zavorth daily brief redactor.',
          'You receive structured facts collected from system events and produce a concise, human-readable daily brief.',
          'Rules: preserve every fact. Never invent information. Never add opinions.',
          'Group related items. Prioritize critical and high importance items first.',
          'Keep the brief under 300 words. Use plain, clear language.',
          'Respond ONLY with the brief text — no preamble, no JSON.',
        ].join('\n'),
      },
      { role: 'user' as const, content: factLines.join('\n') },
    ];

    try {
      const response = await this.llm.chat(messages);
      const content = response.content;
      if (!content || !content.trim()) {
        warnings.push('llm_returned_empty: falling back to factual list');
        return this.renderFactualList(facts);
      }
      return content.trim();
    } catch (err: unknown) {
      warnings.push(`llm_error: ${err instanceof Error ? err.message : String(err)}`);
      logger.warn('[DailyBrief] LLM redaction failed; falling back to factual list.', {
        error: err instanceof Error ? err.message : String(err),
      });
      return this.renderFactualList(facts);
    }
  }

  private renderFactualList(facts: BriefFact[]): string {
    const lines: string[] = ['Daily Brief — Factual List', ''];
    for (const fact of facts) {
      const marker = fact.importance === 'critical' ? '🔴' : fact.importance === 'high' ? '🟡' : '•';
      lines.push(`${marker} [${fact.eventType}] ${fact.title}${fact.detail ? ` — ${fact.detail}` : ''}`);
    }
    return lines.join('\n');
  }

  private buildResult(
    briefId: string,
    generatedAt: string,
    facts: readonly BriefFact[],
    redactedText: string,
    llmUsed: boolean,
    warnings: string[],
    deliveryTargets: readonly string[],
  ): CompanionBriefResult {
    return {
      briefId,
      generatedAt,
      factsCount: facts.length,
      redactedText,
      facts,
      deliveryTargets,
      ok: true,
      llmUsed,
      warnings,
    };
  }

  private async publish(result: CompanionBriefResult): Promise<void> {
    if (!this.eventBus) return;
    try {
      await this.eventBus.emit(COMPANION_BRIEF_EVENT, {
        briefId: result.briefId,
        factsCount: result.factsCount,
        llmUsed: result.llmUsed,
        redactedText: result.redactedText.slice(0, 2000),
        generatedAt: result.generatedAt,
      });
    } catch (err: unknown) {
      logger.warn('[DailyBrief] Failed to publish brief event', {
        briefId: result.briefId,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  public getAccumulatedFactCount(): number {
    return this.accumulatedFacts.length;
  }
}
