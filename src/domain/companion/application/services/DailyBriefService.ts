import { logger } from '../../../../logger.js';
import {
  BRIEF_FACT_SCHEMA,
  COMPANION_BRIEF_EVENT,
  BriefGenerationError,
  type BriefFact,
  type CompanionBriefResult,
  type CompanionEventBusPort,
  type ICompanionBriefDeliveryPort,
  type ICompanionLlmPort,
  type IBriefFactSource,
} from '../../contracts/CompanionBriefContracts.js';

export interface DailyBriefServiceOptions {
  readonly factSources?: readonly IBriefFactSource[];
  readonly llm?: ICompanionLlmPort | null;
  readonly delivery?: ICompanionBriefDeliveryPort | null;
  readonly eventBus?: CompanionEventBusPort | null;
  readonly maxFactsPerBrief?: number;
  readonly idFactory?: () => string;
  readonly now?: () => Date;
  readonly targetChannel?: string;
}

/**
 * Companion daily brief service (F2).
 *
 * Collects structured facts from registered sources, optionally redacts them
 * into human-readable text via an LLM, and delivers the result to the
 * configured channel. Facts are always preserved verbatim; the LLM only
 * rephrases and prioritizes. Without an LLM, the brief degrades to a
 * structured factual list — it never fabricates content.
 */
export class DailyBriefService {
  private readonly factSources = new Map<string, IBriefFactSource>();
  private readonly llm: ICompanionLlmPort | null;
  private readonly delivery: ICompanionBriefDeliveryPort | null;
  private readonly eventBus: CompanionEventBusPort | null;
  private readonly maxFactsPerBrief: number;
  private readonly idFactory: () => string;
  private readonly now: () => Date;
  private readonly targetChannel: string;

  public constructor(options: DailyBriefServiceOptions = {}) {
    for (const source of options.factSources ?? []) {
      this.factSources.set(source.sourceId, source);
    }
    this.llm = options.llm ?? null;
    this.delivery = options.delivery ?? null;
    this.eventBus = options.eventBus ?? null;
    this.maxFactsPerBrief = options.maxFactsPerBrief ?? 30;
    this.idFactory = options.idFactory ?? (() => `brief-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`);
    this.now = options.now ?? (() => new Date());
    this.targetChannel = options.targetChannel ?? 'telegram';
  }

  public registerFactSource(source: IBriefFactSource): void {
    this.factSources.set(source.sourceId, source);
  }

  public listFactSourceIds(): readonly string[] {
    return Array.from(this.factSources.keys());
  }

  public async runDailyBrief(): Promise<CompanionBriefResult> {
    const briefId = this.idFactory();
    const generatedAt = this.now().toISOString();
    const warnings: string[] = [];

    if (this.factSources.size === 0) {
      logger.warn('[DailyBrief] No fact sources registered; brief will be empty.');
    }

    const { facts, warnings: collectWarnings } = await this.collectFacts();
    warnings.push(...collectWarnings);

    if (facts.length === 0) {
      logger.info('[DailyBrief] No facts collected for the brief.', { briefId });
      const emptyResult = this.buildResult(briefId, generatedAt, [], 'No pending items for today.', false, warnings, []);
      await this.publish(emptyResult);
      return emptyResult;
    }

    const sorted = this.prioritizeFacts(facts).slice(0, this.maxFactsPerBrief);
    const { text: redactedText, llmUsed } = await this.redactWithLlm(sorted, warnings);

    const result = this.buildResult(briefId, generatedAt, sorted, redactedText, llmUsed, warnings, []);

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

    return result;
  }

  private async collectFacts(): Promise<{ facts: BriefFact[]; warnings: string[] }> {
    const warnings: string[] = [];
    const collected = await Promise.allSettled(
      Array.from(this.factSources.values()).map(async (source) => ({
        source,
        facts: await source.collectFacts(),
      })),
    );

    const facts: BriefFact[] = [];
    for (const entry of collected) {
      if (entry.status === 'rejected') {
        const message = entry.reason instanceof Error ? entry.reason.message : String(entry.reason);
        warnings.push(`fact_source_failed: ${message}`);
        logger.warn('[DailyBrief] Fact source failed to collect', { error: message });
        continue;
      }
      for (const fact of entry.value.facts) {
        const parsed = BRIEF_FACT_SCHEMA.safeParse(fact);
        if (!parsed.success) {
          const issue = parsed.error.issues[0]?.message ?? 'invalid fact';
          warnings.push(`invalid_fact_from_${entry.value.source.sourceId}: ${issue}`);
          logger.warn('[DailyBrief] Dropped invalid brief fact', { sourceId: entry.value.source.sourceId, issue });
          continue;
        }
        facts.push(parsed.data);
      }
    }
    return { facts, warnings };
  }

  private prioritizeFacts(facts: BriefFact[]): BriefFact[] {
    const priority = { critical: 0, high: 1, medium: 2, low: 3 } as const;
    return [...facts].sort((a, b) => priority[a.importance] - priority[b.importance]);
  }

  private async redactWithLlm(facts: BriefFact[], warnings: string[]): Promise<{ text: string; llmUsed: boolean }> {
    if (!this.llm) {
      warnings.push('llm_unavailable: factual list only');
      return { text: this.renderFactualList(facts), llmUsed: false };
    }

    const factLines = facts.map((f, i) => `${i + 1}. [${f.kind}] ${f.title}${f.detail ? ` — ${f.detail}` : ''} (source: ${f.sourceId}, importance: ${f.importance})`);
    const messages = [
      {
        role: 'system' as const,
        content: [
          'You are the Zavorth daily brief redactor.',
          'You receive structured facts and produce a concise, human-readable daily brief.',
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
        return { text: this.renderFactualList(facts), llmUsed: false };
      }
      return { text: content.trim(), llmUsed: true };
    } catch (err: unknown) {
      warnings.push(`llm_error: ${err instanceof Error ? err.message : String(err)}`);
      logger.warn('[DailyBrief] LLM redaction failed; falling back to factual list.', {
        error: err instanceof Error ? err.message : String(err),
      });
      return { text: this.renderFactualList(facts), llmUsed: false };
    }
  }

  private renderFactualList(facts: BriefFact[]): string {
    const lines: string[] = ['Daily Brief — Factual List', ''];
    for (const fact of facts) {
      const marker = fact.importance === 'critical' ? '🔴' : fact.importance === 'high' ? '🟡' : '•';
      lines.push(`${marker} [${fact.kind}] ${fact.title}${fact.detail ? ` — ${fact.detail}` : ''} (${fact.sourceId})`);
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
        deliveryTargets: result.deliveryTargets,
        generatedAt: result.generatedAt,
      });
    } catch (err: unknown) {
      logger.warn('[DailyBrief] Failed to publish brief event', {
        briefId: result.briefId,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
}
