import { z } from 'zod';

/**
 * Companion daily brief contracts (F2).
 *
 * The brief aggregates structured facts from registered sources and,
 * optionally, redacts them into human-readable text via an LLM. Facts are
 * always preserved verbatim; the LLM only rephrases and orders. Without an
 * LLM, the brief degrades to a factual list — never fabricates content.
 */

export type BriefFactKind =
  | 'vigilance_insight'
  | 'task_update'
  | 'connector_event'
  | 'system_health'
  | 'schedule_reminder'
  | 'custom';

export const BRIEF_FACT_SCHEMA = z.object({
  id: z.string().trim().min(1),
  sourceId: z.string().trim().min(1),
  kind: z.enum(['vigilance_insight', 'task_update', 'connector_event', 'system_health', 'schedule_reminder', 'custom']),
  title: z.string().trim().min(1),
  detail: z.string().trim().optional(),
  importance: z.enum(['critical', 'high', 'medium', 'low']).default('medium'),
  timestamp: z.string().optional(),
});

export type BriefFact = z.infer<typeof BRIEF_FACT_SCHEMA>;

/** A single brief data source. Adapters translate one domain each. */
export interface IBriefFactSource {
  readonly sourceId: string;
  collectFacts(): Promise<BriefFact[]>;
}

export const COMPANION_BRIEF_EVENT = 'agent.companion.brief';

export interface CompanionBriefResult {
  readonly briefId: string;
  readonly generatedAt: string;
  readonly factsCount: number;
  readonly redactedText: string;
  readonly facts: readonly BriefFact[];
  readonly deliveryTargets: readonly string[];
  readonly ok: boolean;
  readonly llmUsed: boolean;
  readonly warnings: readonly string[];
}

export interface ICompanionBriefDeliveryPort {
  deliver(brief: CompanionBriefResult, channel: string): Promise<{ delivered: boolean; channel: string }>;
}

export class BriefGenerationError extends Error {
  public readonly code = 'BRIEF_GENERATION_ERROR';
  public constructor(message: string, options?: { cause?: unknown }) {
    super(message, options ? { cause: options.cause } : undefined);
    this.name = 'BriefGenerationError';
  }
}
